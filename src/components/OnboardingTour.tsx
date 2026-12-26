import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Contrast,
  FlaskConical,
  Minus,
  Moon,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { NotificationSettings, NotificationTone } from '../db/notificationSettings';
import {
  CAMP_NAME_PLACEHOLDERS,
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
  CheckInPulseSignal,
  CityGrowth,
  CompanionSpecies,
  DailyLog,
  Habit,
  HabitInputType,
  HabitTargetDirection,
  JournalEntry,
  MonthlyGoal,
  Pillar,
  TabId,
  TerrariumEvolution,
  WeatherState,
} from '../types/models';
import { CompanionSpeciesIcon } from './CompanionSpeciesIcon';
import { PILLAR_INFO, PillarBadge } from './PillarBadge';
import { TerrariumCanvas } from './TerrariumCanvas';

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
  growth: CityGrowth;
  weather: WeatherState;
  evolution: TerrariumEvolution;
  checkInPulse: CheckInPulseSignal | null;
  isToughDay?: boolean;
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

interface WizardStepMeta {
  stepNumber: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  subtitle: string;
}

const WIZARD_STEPS: readonly WizardStepMeta[] = [
  {
    stepNumber: 1,
    title: 'Name Your Camp & Companion',
    subtitle:
      'Your living pixel terrarium grows permanently with every check-in—zero streak punishment. Give your camp and companion a name that feels like home.',
  },
  {
    stepNumber: 2,
    title: 'Log Today’s Pulse',
    subtitle:
      'Tap 1–5 for Physical, Mental, and Spiritual below and watch your camp’s sky and companion react in real time.',
  },
  {
    stepNumber: 3,
    title: 'Make Your Daily Habits Yours',
    subtitle:
      'Keep 3 to 7 realistic habits you can actually touch on low-energy days. Personalize at least one habit in each pillar.',
  },
  {
    stepNumber: 4,
    title: 'Context Chips & Day 1 Intention',
    subtitle:
      'Add at least 2 personal context chips and a short intention so your offline journal starts learning what energizes or drains you.',
  },
  {
    stepNumber: 5,
    title: 'First Monthly Goal & Sparks',
    subtitle:
      'Set one steady monthly target with 2 tiny 2-minute Sparks so you always have a friction-free way in when you feel stuck.',
  },
  {
    stepNumber: 6,
    title: 'Protect Your Evenings',
    subtitle:
      'Choose calm local check-in and screen-off times. Everything stays offline on your device.',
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
const SCORES = [1, 2, 3, 4, 5] as const;

const TONE_OPTIONS: ReadonlyArray<{ id: NotificationTone; label: string; desc: string }> = [
  { id: 'cozy', label: 'Cozy', desc: 'Gentle & warm' },
  { id: 'direct', label: 'Direct', desc: 'Short & clear' },
  { id: 'coach', label: 'Coach', desc: 'Grounded nudge' },
];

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
  growth,
  weather,
  evolution,
  checkInPulse,
  isToughDay = false,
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
  const [newHabitInputType, setNewHabitInputType] = useState<HabitInputType>('check');
  const [newHabitUnit, setNewHabitUnit] = useState('');
  const [newHabitTarget, setNewHabitTarget] = useState('');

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

  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const intentionRef = useRef<HTMLTextAreaElement | null>(null);

  // Hydrate drafts cleanly whenever the wizard opens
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
        inputType: h.inputType,
        unit: h.unit,
        targetValue: h.targetValue,
        targetDirection: h.targetDirection,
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

  // Reset scroll to top on step change
  useEffect(() => {
    if (!isOpen) return;
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [isOpen, stepIdx]);

  // Auto-grow Day 1 intention textarea
  useLayoutEffect(() => {
    const el = intentionRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [intentionDraft, stepIdx]);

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
          ? 'Pick a personal camp name instead of "Terracast" to continue.'
          : 'Enter a Camp Name (at least 2 characters) to continue.';
      }
      return 'Give your companion a short name to continue.';
    }
    if (stepIdx === 1 && !step2Valid) {
      const missing: string[] = [];
      if (!isValidPillarScore(todayLog.physical)) missing.push('Physical');
      if (!isValidPillarScore(todayLog.mental)) missing.push('Mental');
      if (!isValidPillarScore(todayLog.spiritual)) missing.push('Spiritual');
      return `Tap a 1–5 rating for ${missing.join(', ')} to continue.`;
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
    if (stepIdx === 5 && !step6Valid) {
      return 'Pick a time for Check-In, Phone-Off, and Sleep Wind-Down.';
    }
    return null;
  }, [
    stepIdx,
    step1Valid,
    campNameDraft,
    step2Valid,
    todayLog.physical,
    todayLog.mental,
    todayLog.spiritual,
    step3Validation,
    step4Validation,
    step5Validation,
    step6Valid,
  ]);

  const previewCompanion = useMemo(
    () => ({
      ...profile.companion,
      name: companionNameDraft.trim() || 'Pip',
      species: companionSpeciesDraft,
    }),
    [profile.companion, companionNameDraft, companionSpeciesDraft]
  );

  if (!isOpen) return null;

  const currentStep = WIZARD_STEPS[stepIdx];

  // Step 3 helpers
  const updateHabitDraft = (id: string, patch: Partial<OnboardingHabitDraft>) => {
    setHabitDrafts((prev) => prev.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  };

  const handleAddDraftHabit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newHabitLabel.trim();
    if (!clean) return;
    let parsedTarget: number | string | undefined;
    if (newHabitInputType === 'number' && newHabitTarget.trim() !== '') {
      const n = Number(newHabitTarget);
      if (Number.isFinite(n) && n >= 0) parsedTarget = n;
    } else if (newHabitInputType === 'time' && newHabitTarget.trim() !== '') {
      parsedTarget = newHabitTarget.trim();
    }
    const defaultDir: HabitTargetDirection | undefined =
      parsedTarget !== undefined
        ? newHabitInputType === 'time'
          ? 'at_most'
          : 'at_least'
        : undefined;
    const created: OnboardingHabitDraft = {
      id: `habit-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: clean,
      pillar: newHabitPillar,
      active: true,
      customized: true,
      isNew: true,
      ...(newHabitInputType !== 'check' ? { inputType: newHabitInputType } : {}),
      ...(newHabitInputType === 'number' && newHabitUnit.trim()
        ? { unit: newHabitUnit.trim() }
        : {}),
      ...(parsedTarget !== undefined ? { targetValue: parsedTarget, targetDirection: defaultDir } : {}),
    };
    setHabitDrafts((prev) => [...prev, created]);
    setNewHabitLabel('');
    setNewHabitInputType('check');
    setNewHabitUnit('');
    setNewHabitTarget('');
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
          .map((d, idx) => {
            const type = d.inputType && d.inputType !== 'check' ? d.inputType : undefined;
            const unit = type === 'number' && d.unit?.trim() ? d.unit.trim() : undefined;
            const targetValue =
              type && d.targetValue !== undefined && d.targetValue !== ''
                ? d.targetValue
                : undefined;
            const targetDirection =
              type && targetValue !== undefined
                ? d.targetDirection ?? (type === 'time' ? 'at_most' : 'at_least')
                : undefined;
            return {
              id: d.id,
              label: d.label.trim(),
              pillar: d.pillar,
              active: d.active,
              createdAt: existingCreatedMap.get(d.id) ?? now + idx,
              ...(type ? { inputType: type } : {}),
              ...(unit ? { unit } : {}),
              ...(targetValue !== undefined ? { targetValue } : {}),
              ...(targetDirection ? { targetDirection } : {}),
            };
          });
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Terracast setup step ${currentStep.stepNumber} of 6`}
      data-testid="onboarding-tour-overlay"
      className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#0E1110] text-[#EFECE4]"
    >
      <div className="h-[100dvh] w-full max-w-[480px] mx-auto flex flex-col overflow-hidden sm:border-x sm:border-white/[0.06]">
        {/* Sticky Top Bar */}
        <header className="shrink-0 pt-[env(safe-area-inset-top)] border-b border-white/[0.06] bg-[#0E1110] px-5 pb-3.5">
          <div className="pt-3.5 space-y-3">
            {/* 6-Segment Progress Bar */}
            <div
              className="grid grid-cols-6 gap-1.5"
              role="progressbar"
              aria-label="Setup progress"
              aria-valuenow={currentStep.stepNumber}
              aria-valuemin={1}
              aria-valuemax={6}
            >
              {WIZARD_STEPS.map((s, idx) => (
                <span
                  key={s.stepNumber}
                  className={`h-1.5 rounded-full transition-colors ${
                    idx <= stepIdx ? 'bg-[#EFECE4]' : 'bg-white/[0.12]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                data-testid="tour-step-label"
                className="font-mono text-xs font-medium text-neutral-400 tabular-nums"
              >
                Step {currentStep.stepNumber} of 6
              </span>

              {replayMode && onExitReplay && (
                <button
                  type="button"
                  onClick={onExitReplay}
                  data-testid="tour-exit-replay-btn"
                  className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-full bg-white/[0.06] text-xs font-medium text-neutral-300 hover:bg-white/[0.12] hover:text-[#EFECE4] transition-colors touch-manipulation"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Close</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Focused Scrollable Body */}
        <div
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-6 space-y-6"
        >
          {/* Step Heading */}
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[#EFECE4] leading-tight">
              {currentStep.title}
            </h1>
            <p className="text-sm leading-relaxed text-neutral-400">
              {currentStep.subtitle}
            </p>
          </div>

          {/* STEP 1 — Name Your Camp & Meet Your Companion */}
          {stepIdx === 0 && (
            <div className="space-y-6">
              <TerrariumCanvas
                campName={campNameDraft.trim() || undefined}
                companion={previewCompanion}
                isToughDay={isToughDay}
                growth={growth}
                weather={weather}
                evolution={evolution}
                checkInPulse={checkInPulse}
                compactPreview
              />

              {/* Camp Name */}
              <div className="space-y-2">
                <label htmlFor="wizard-camp-name" className="block text-xs font-semibold text-neutral-300">
                  Camp Name
                </label>
                <input
                  id="wizard-camp-name"
                  data-testid="tour-camp-name-input"
                  type="text"
                  value={campNameDraft}
                  onChange={(e) => setCampNameDraft(e.target.value)}
                  maxLength={32}
                  placeholder="e.g., Pine Hollow"
                  className="w-full min-h-[48px] rounded-2xl border border-transparent bg-[#1E2421] px-4 text-base text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {CAMP_NAME_PLACEHOLDERS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setCampNameDraft(example)}
                      className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-neutral-300 hover:bg-white/[0.12] hover:text-[#EFECE4] transition-colors touch-manipulation"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>

              {/* Companion Species Picker */}
              <div className="space-y-2.5">
                <span className="block text-xs font-semibold text-neutral-300">
                  Choose Your Companion
                </span>
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Companion species">
                  {COMPANION_SPECIES_OPTIONS.map((opt) => {
                    const selected = companionSpeciesDraft === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`tour-species-${opt.id}`}
                        onClick={() => setCompanionSpeciesDraft(opt.id)}
                        className={`flex items-center gap-3 min-h-[60px] rounded-2xl px-3.5 py-2.5 text-left transition-all touch-manipulation active:scale-[0.98] ${
                          selected
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'bg-[#161B18] border border-white/[0.06] text-[#EFECE4] hover:bg-[#1E2421]'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            selected ? 'bg-[#161B18]' : 'bg-[#1E2421]'
                          }`}
                        >
                          <CompanionSpeciesIcon
                            species={opt.id}
                            className="w-7 h-7"
                          />
                        </span>
                        <div className="min-w-0">
                          <span className="block text-sm font-semibold leading-tight">
                            {opt.label}
                          </span>
                          <span
                            className={`block text-[11px] leading-snug mt-0.5 ${
                              selected ? 'text-[#111412]/70' : 'text-neutral-400'
                            }`}
                          >
                            {opt.tagline}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Companion Name */}
              <div className="space-y-2">
                <label htmlFor="wizard-companion-name" className="block text-xs font-semibold text-neutral-300">
                  Companion Name
                </label>
                <input
                  id="wizard-companion-name"
                  data-testid="tour-companion-name-input"
                  type="text"
                  value={companionNameDraft}
                  onChange={(e) => setCompanionNameDraft(e.target.value)}
                  maxLength={20}
                  placeholder="e.g., Pip, Milo, or Bramble"
                  className="w-full min-h-[48px] rounded-2xl border border-transparent bg-[#1E2421] px-4 text-base text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                />
              </div>

              {/* Display Style */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-neutral-300">
                  Display Style
                </span>
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Display style">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!preferredGrayscale}
                    onClick={() => {
                      setPreferredGrayscale(false);
                      onSetBwPreview(false);
                    }}
                    className={`flex items-center justify-center gap-2 min-h-[48px] rounded-2xl text-sm font-semibold transition-all touch-manipulation ${
                      !preferredGrayscale
                        ? 'bg-[#EFECE4] text-[#111412]'
                        : 'bg-[#161B18] border border-white/[0.06] text-neutral-300 hover:bg-[#1E2421]'
                    }`}
                  >
                    <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Color</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={preferredGrayscale}
                    onClick={() => {
                      setPreferredGrayscale(true);
                      onSetBwPreview(true);
                    }}
                    className={`flex items-center justify-center gap-2 min-h-[48px] rounded-2xl text-sm font-semibold transition-all touch-manipulation ${
                      preferredGrayscale
                        ? 'bg-[#EFECE4] text-[#111412]'
                        : 'bg-[#161B18] border border-white/[0.06] text-neutral-300 hover:bg-[#1E2421]'
                    }`}
                  >
                    <Contrast className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Minimalist B&amp;W</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2 — Log Today's Pulse (Live Sky Preview) */}
          {stepIdx === 1 && (
            <div className="space-y-6">
              <TerrariumCanvas
                campName={campNameDraft.trim() || profile.campName || undefined}
                companion={previewCompanion}
                isToughDay={isToughDay}
                growth={growth}
                weather={weather}
                evolution={evolution}
                checkInPulse={checkInPulse}
                compactPreview
              />

              <div className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-5">
                {PILLARS.map((pillarId) => {
                  const info = PILLAR_INFO[pillarId];
                  const currentScore = todayLog[pillarId];
                  return (
                    <div key={pillarId} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PillarBadge pillar={pillarId} compact />
                          <span className="text-sm font-semibold text-[#EFECE4]">
                            {info.label}
                          </span>
                          <span className="text-xs text-neutral-400">· {info.hint}</span>
                        </div>
                        {isValidPillarScore(currentScore) && (
                          <Check className="w-4 h-4 text-[#EFECE4]" strokeWidth={2.5} aria-hidden="true" />
                        )}
                      </div>

                      <div
                        className="grid grid-cols-5 gap-2"
                        role="group"
                        aria-label={`${info.label} rating`}
                      >
                        {SCORES.map((val) => {
                          const selected = currentScore === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              aria-pressed={selected}
                              data-testid={`tour-pillar-${pillarId}-${val}`}
                              onClick={() => void onSetPillarScore(pillarId, val)}
                              className={`min-h-[46px] rounded-2xl font-mono text-sm tabular-nums transition-all active:scale-95 touch-manipulation ${
                                selected
                                  ? 'bg-[#EFECE4] text-[#111412] font-bold'
                                  : 'bg-[#1E2421] text-neutral-300 font-medium hover:bg-[#27302C] hover:text-[#EFECE4]'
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
            </div>
          )}

          {/* STEP 3 — Make Your Daily Habits Yours */}
          {stepIdx === 2 && (
            <div className="space-y-5">
              {/* Pillar Progress Strip */}
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#161B18] border border-white/[0.06] px-4 py-3">
                <span className="font-mono text-xs tabular-nums text-neutral-300">
                  {step3Validation.activeCount} active (3–7 ideal)
                </span>
                <div className="flex items-center gap-2">
                  {PILLARS.map((p) => {
                    const done = !step3Validation.missingPillars.includes(p);
                    return (
                      <span
                        key={p}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                          done
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'bg-[#1E2421] text-neutral-400'
                        }`}
                      >
                        {done && <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />}
                        <span>{PILLAR_INFO[p].letter}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Habits Grouped by P / M / S */}
              {PILLARS.map((pillarId) => {
                const info = PILLAR_INFO[pillarId];
                const group = habitDrafts.filter((h) => h.pillar === pillarId);
                return (
                  <section
                    key={pillarId}
                    className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <PillarBadge pillar={pillarId} compact />
                        <h2 className="text-sm font-semibold text-[#EFECE4]">{info.label}</h2>
                      </div>
                      <span className="text-xs text-neutral-400">
                        {!step3Validation.missingPillars.includes(pillarId)
                          ? 'Personalized ✓'
                          : 'Edit or confirm 1'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {group.map((draft) => {
                        const draftType: HabitInputType = draft.inputType ?? 'check';
                        return (
                          <div
                            key={draft.id}
                            className={`rounded-2xl p-2 space-y-2 transition-colors ${
                              draft.active ? 'bg-[#1E2421]' : 'bg-[#131715] opacity-55'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={draft.label}
                                onChange={(e) =>
                                  updateHabitDraft(draft.id, {
                                    label: e.target.value,
                                    customized: true,
                                    active: true,
                                  })
                                }
                                aria-label={`${info.label} habit title`}
                                maxLength={60}
                                className="flex-1 min-w-0 min-h-[40px] rounded-xl bg-transparent px-2.5 text-base sm:text-sm text-[#EFECE4] placeholder:text-neutral-500 focus:bg-[#161B18] focus:outline-none"
                              />

                              {!draft.customized && draft.active && (
                                <button
                                  type="button"
                                  onClick={() => updateHabitDraft(draft.id, { customized: true })}
                                  className="min-h-[34px] px-2.5 rounded-full bg-white/[0.08] text-xs font-medium text-[#EFECE4] hover:bg-[#EFECE4] hover:text-[#111412] transition-colors whitespace-nowrap shrink-0 touch-manipulation"
                                >
                                  Keep
                                </button>
                              )}

                              {draft.customized && draft.active && (
                                <span
                                  aria-label="Personalized"
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EFECE4] text-[#111412]"
                                >
                                  <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  updateHabitDraft(draft.id, { active: !draft.active })
                                }
                                aria-label={
                                  draft.active ? `Hide ${draft.label}` : `Restore ${draft.label}`
                                }
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.08] hover:text-[#EFECE4] touch-manipulation"
                              >
                                {draft.active ? (
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                  <Plus className="w-4 h-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>

                            {draft.active && (
                              <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-0.5">
                                {(['check', 'number', 'time'] as const).map((t) => {
                                  const selected = draftType === t;
                                  const label = t === 'check' ? 'Yes/No' : t === 'number' ? 'Number' : 'Time';
                                  return (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() =>
                                        updateHabitDraft(draft.id, {
                                          inputType: t === 'check' ? undefined : t,
                                          unit: t === 'number' ? draft.unit : undefined,
                                          targetValue: undefined,
                                          targetDirection: t === 'time' ? 'at_most' : 'at_least',
                                          customized: true,
                                        })
                                      }
                                      className={`min-h-[26px] rounded-full px-2.5 font-mono text-[10.5px] font-semibold transition-colors touch-manipulation ${
                                        selected
                                          ? 'bg-[#EFECE4] text-[#111412]'
                                          : 'bg-[#161B18] text-neutral-400 hover:text-[#EFECE4]'
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  );
                                })}

                                {draftType === 'number' && (
                                  <>
                                    <input
                                      type="text"
                                      value={draft.unit ?? ''}
                                      onChange={(e) =>
                                        updateHabitDraft(draft.id, {
                                          unit: e.target.value,
                                          customized: true,
                                        })
                                      }
                                      placeholder="unit"
                                      maxLength={10}
                                      aria-label={`${draft.label} unit`}
                                      className="w-20 min-h-[30px] rounded-lg bg-[#161B18] px-2 font-mono text-base sm:text-xs text-[#EFECE4] placeholder:text-neutral-500 focus:outline-none"
                                    />
                                    <input
                                      type="number"
                                      inputMode="decimal"
                                      step="0.5"
                                      min={0}
                                      value={draft.targetValue ?? ''}
                                      onChange={(e) => {
                                        const v = e.target.value.trim();
                                        updateHabitDraft(draft.id, {
                                          targetValue: v === '' ? undefined : Number(v),
                                          targetDirection: draft.targetDirection ?? 'at_least',
                                          customized: true,
                                        });
                                      }}
                                      placeholder="target"
                                      aria-label={`${draft.label} target`}
                                      className="w-20 min-h-[30px] rounded-lg bg-[#161B18] px-2 font-mono text-base sm:text-xs text-[#EFECE4] placeholder:text-neutral-500 focus:outline-none"
                                    />
                                  </>
                                )}

                                {draftType === 'time' && (
                                  <input
                                    type="time"
                                    value={typeof draft.targetValue === 'string' ? draft.targetValue : ''}
                                    onChange={(e) =>
                                      updateHabitDraft(draft.id, {
                                        targetValue: e.target.value || undefined,
                                        targetDirection: draft.targetDirection ?? 'at_most',
                                        customized: true,
                                      })
                                    }
                                    aria-label={`${draft.label} target time`}
                                    className="min-h-[30px] rounded-lg bg-[#161B18] px-2 font-mono text-base sm:text-xs text-[#EFECE4] focus:outline-none"
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              {/* Add Custom Habit Form */}
              <form
                onSubmit={handleAddDraftHabit}
                className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-4 space-y-3"
              >
                <span className="block text-xs font-semibold text-neutral-300">
                  Add a Custom Habit or Tracker
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newHabitLabel}
                    onChange={(e) => setNewHabitLabel(e.target.value)}
                    placeholder={
                      newHabitInputType === 'number'
                        ? 'e.g., Sleep Hours'
                        : newHabitInputType === 'time'
                          ? 'e.g., Wake Time'
                          : 'e.g., 20-min outdoor walk'
                    }
                    maxLength={60}
                    className="flex-1 min-h-[44px] rounded-2xl border border-transparent bg-[#1E2421] px-3.5 text-base text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-2xl bg-[#EFECE4] text-xs font-semibold text-[#111412] hover:bg-[#FAF7F0] whitespace-nowrap touch-manipulation"
                  >
                    Add
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {PILLARS.map((p) => {
                    const selected = newHabitPillar === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setNewHabitPillar(p)}
                        className={`min-h-[36px] rounded-full text-xs font-semibold transition-colors touch-manipulation ${
                          selected
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                        }`}
                      >
                        {PILLAR_INFO[p].letter} · {PILLAR_INFO[p].label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {(['check', 'number', 'time'] as const).map((t) => {
                    const selected = newHabitInputType === t;
                    const label = t === 'check' ? 'Yes / No' : t === 'number' ? 'Number' : 'Time';
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setNewHabitInputType(t);
                          setNewHabitTarget('');
                          if (t !== 'number') setNewHabitUnit('');
                        }}
                        className={`min-h-[32px] rounded-full px-3 font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
                          selected
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {newHabitInputType === 'number' && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newHabitUnit}
                      onChange={(e) => setNewHabitUnit(e.target.value)}
                      placeholder="Unit (e.g., hrs)"
                      maxLength={12}
                      className="min-h-[40px] rounded-xl bg-[#1E2421] px-3 text-base sm:text-xs text-[#EFECE4] placeholder:text-neutral-500 focus:outline-none"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min={0}
                      value={newHabitTarget}
                      onChange={(e) => setNewHabitTarget(e.target.value)}
                      placeholder="Target (optional)"
                      className="min-h-[40px] rounded-xl bg-[#1E2421] px-3 font-mono text-base sm:text-xs text-[#EFECE4] placeholder:text-neutral-500 focus:outline-none"
                    />
                  </div>
                )}
                {newHabitInputType === 'time' && (
                  <input
                    type="time"
                    value={newHabitTarget}
                    onChange={(e) => setNewHabitTarget(e.target.value)}
                    aria-label="Custom time habit target"
                    className="min-h-[40px] rounded-xl bg-[#1E2421] px-3 font-mono text-base sm:text-xs text-[#EFECE4] focus:outline-none"
                  />
                )}
              </form>
            </div>
          )}

          {/* STEP 4 — Personalize Context Chips & Day 1 Intention */}
          {stepIdx === 3 && (
            <div className="space-y-6">
              {/* Custom Chips Creator */}
              <div className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#EFECE4]">
                    Your Context Chips
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-neutral-400">
                    {customChipsPrefs.customChips.length}/2 custom added
                  </span>
                </div>

                {/* Inline Custom Chip Creator */}
                <form onSubmit={handleAddCustomChip} className="flex gap-2">
                  <input
                    type="text"
                    data-testid="tour-custom-chip-input"
                    value={newChipInput}
                    onChange={(e) => setNewChipInput(e.target.value)}
                    placeholder="e.g., coffee-late, deep-talk, gym"
                    maxLength={24}
                    className="flex-1 min-h-[46px] rounded-2xl border border-transparent bg-[#1E2421] px-3.5 text-base text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="tour-add-chip-btn"
                    className="min-h-[46px] px-4 rounded-2xl bg-[#EFECE4] text-sm font-semibold text-[#111412] hover:bg-[#FAF7F0] whitespace-nowrap touch-manipulation"
                  >
                    Add
                  </button>
                </form>

                {/* Custom Chips List */}
                {customChipsPrefs.customChips.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {customChipsPrefs.customChips.map((chip) => (
                      <span
                        key={chip}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#EFECE4] pl-3 pr-2 py-1.5 text-sm font-semibold text-[#111412]"
                      >
                        <span>{chip}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomChip(chip)}
                          aria-label={`Remove custom chip ${chip}`}
                          className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-black/10 touch-manipulation"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Starter Chips Selector */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <span className="block text-xs text-neutral-400">
                    Starter chips (tap to hide ones you don&apos;t need):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {STARTER_CONTEXT_CHIPS.map((chip) => {
                      const active = !customChipsPrefs.hiddenStarterChips.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleStarterChip(chip)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-colors touch-manipulation ${
                            active
                              ? 'bg-[#1E2421] text-[#EFECE4] font-medium'
                              : 'bg-transparent text-neutral-500 line-through opacity-60 hover:opacity-100'
                          }`}
                        >
                          <span>{chip}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Day 1 Intention Auto-Growing Textarea */}
              <div className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-2.5">
                <label
                  htmlFor="wizard-day1-intention"
                  className="block text-[15px] font-semibold text-[#EFECE4]"
                >
                  Day 1 Intention
                </label>
                <p className="text-xs text-neutral-400">
                  Saved as your first journal win to anchor this season.
                </p>
                <textarea
                  ref={intentionRef}
                  id="wizard-day1-intention"
                  data-testid="tour-intention-input"
                  rows={2}
                  value={intentionDraft}
                  onChange={(e) => setIntentionDraft(e.target.value)}
                  placeholder="e.g., Protect calm mornings and leave my phone outside the bedroom."
                  className="w-full rounded-2xl border border-transparent bg-[#1E2421] px-4 py-3 text-base leading-relaxed text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none resize-none overflow-hidden"
                />
              </div>
            </div>
          )}

          {/* STEP 5 — Set Your First Monthly Goal & Sparks */}
          {stepIdx === 4 && (
            <div className="space-y-5">
              <div className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-5">
                {/* Goal Title */}
                <div className="space-y-2">
                  <label htmlFor="wizard-goal-title" className="block text-xs font-semibold text-neutral-300">
                    Monthly Goal Title
                  </label>
                  <input
                    id="wizard-goal-title"
                    data-testid="tour-goal-title-input"
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    maxLength={64}
                    placeholder="e.g., Protect 10:30 PM wind-down"
                    className="w-full min-h-[48px] rounded-2xl border border-transparent bg-[#1E2421] px-4 text-base text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                  />
                </div>

                {/* Pillar Picker */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-neutral-300">Pillar</span>
                  <div className="grid grid-cols-3 gap-2">
                    {PILLARS.map((p) => {
                      const info = PILLAR_INFO[p];
                      const selected = goalPillar === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setGoalPillar(p)}
                          className={`min-h-[44px] rounded-2xl text-xs font-semibold transition-colors touch-manipulation ${
                            selected
                              ? 'bg-[#EFECE4] text-[#111412]'
                              : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                          }`}
                        >
                          {info.letter} · {info.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Target Days Stepper */}
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#1E2421] px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#EFECE4]">Target Days</p>
                    <p className="text-xs text-neutral-400">Flexible monthly cadence (1–31)</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGoalTargetReps((r) => Math.max(1, r - 1))}
                      disabled={goalTargetReps <= 1}
                      aria-label="Decrease target days"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-[#161B18] text-[#EFECE4] disabled:opacity-35 hover:bg-white/[0.12] touch-manipulation"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-mono text-base font-semibold tabular-nums text-[#EFECE4]">
                      {goalTargetReps}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGoalTargetReps((r) => Math.min(31, r + 1))}
                      disabled={goalTargetReps >= 31}
                      aria-label="Increase target days"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-[#161B18] text-[#EFECE4] disabled:opacity-35 hover:bg-white/[0.12] touch-manipulation"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* 2-Minute Spark Actions */}
              <div className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-3.5">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#EFECE4]">
                    2-Minute Starter Sparks
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    Add 2 tiny entry moves for when you feel frozen or tired.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {sparkInputs.map((spark, idx) => (
                    <input
                      key={idx}
                      type="text"
                      data-testid={`tour-spark-input-${idx}`}
                      value={spark}
                      onChange={(e) => handleUpdateSpark(idx, e.target.value)}
                      maxLength={80}
                      placeholder={
                        idx === 0
                          ? 'Spark 1: e.g., Plug phone in across the room'
                          : 'Spark 2: e.g., Put on shoes and step outside for 2 min'
                      }
                      className="w-full min-h-[46px] rounded-2xl border border-transparent bg-[#1E2421] px-4 text-base text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                    />
                  ))}
                </div>

                {sparkInputs.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setSparkInputs((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300 hover:text-[#EFECE4] touch-manipulation"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add another spark</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 6 — Protect Your Evenings & Enter Camp */}
          {stepIdx === 5 && (
            <div className="space-y-5">
              <div className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Moon className="w-4 h-4 text-[#EFECE4]" aria-hidden="true" />
                  <h2 className="text-[15px] font-semibold text-[#EFECE4]">
                    Daily &amp; Evening Cadence
                  </h2>
                </div>

                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#1E2421] px-4 py-3">
                    <div>
                      <span className="block text-sm font-medium text-[#EFECE4]">Daily Check-In</span>
                      <span className="block text-xs text-neutral-400">15-second morning pulse</span>
                    </div>
                    <input
                      type="time"
                      value={morningTime}
                      onChange={(e) => setMorningTime(e.target.value)}
                      className="min-h-[40px] rounded-xl bg-[#161B18] px-3 font-mono text-base text-[#EFECE4] focus:outline-none focus:ring-2 focus:ring-[#EFECE4]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#1E2421] px-4 py-3">
                    <div>
                      <span className="block text-sm font-medium text-[#EFECE4]">Get-Off-Phone Cutoff</span>
                      <span className="block text-xs text-neutral-400">Calm 10-second screen curtain</span>
                    </div>
                    <input
                      type="time"
                      value={phoneOffTime}
                      onChange={(e) => setPhoneOffTime(e.target.value)}
                      className="min-h-[40px] rounded-xl bg-[#161B18] px-3 font-mono text-base text-[#EFECE4] focus:outline-none focus:ring-2 focus:ring-[#EFECE4]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-2xl bg-[#1E2421] px-4 py-3">
                    <div>
                      <span className="block text-sm font-medium text-[#EFECE4]">Sleep Wind-Down</span>
                      <span className="block text-xs text-neutral-400">Restful lights-out cue</span>
                    </div>
                    <input
                      type="time"
                      value={sleepTime}
                      onChange={(e) => setSleepTime(e.target.value)}
                      className="min-h-[40px] rounded-xl bg-[#161B18] px-3 font-mono text-base text-[#EFECE4] focus:outline-none focus:ring-2 focus:ring-[#EFECE4]"
                    />
                  </label>
                </div>

                {/* Nudge Tone */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <span className="block text-xs font-semibold text-neutral-300">Nudge Tone</span>
                  <div className="grid grid-cols-3 gap-2">
                    {TONE_OPTIONS.map((t) => {
                      const selected = toneDraft === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setToneDraft(t.id)}
                          className={`rounded-2xl px-2.5 py-2.5 text-center transition-colors touch-manipulation ${
                            selected
                              ? 'bg-[#EFECE4] text-[#111412]'
                              : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                          }`}
                        >
                          <span className="block text-xs font-semibold">{t.label}</span>
                          <span
                            className={`block text-[10px] mt-0.5 ${
                              selected ? 'text-[#111412]/70' : 'text-neutral-400'
                            }`}
                          >
                            {t.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Quiet Lab Preview Card */}
              <div className="rounded-3xl border border-white/[0.07] bg-[#141820] p-5 space-y-2">
                <div className="flex items-center gap-2 text-[#F1F5F9]">
                  <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <h3 className="text-sm font-semibold tracking-tight">
                    How the Quiet Lab Works
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  The Lab stays calmly in Standby while you build your first 7 days of check-ins.
                  Once calibrated, it surfaces your strongest habit lifts, next-day lag patterns,
                  and personal N-of-1 experiments—100% offline on this device.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar */}
        <footer className="shrink-0 border-t border-white/[0.06] bg-[#0E1110] px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2.5">
          {!canProceed && lockReason && (
            <p
              role="status"
              data-testid="tour-lock-reason"
              className="text-center text-xs leading-snug text-neutral-400"
            >
              {lockReason}
            </p>
          )}

          <div className="flex items-center gap-2.5">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                data-testid="tour-back-btn"
                className="inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-2xl bg-[#1E2421] px-4 text-sm font-semibold text-[#EFECE4] hover:bg-[#27302C] active:scale-[0.98] transition-all shrink-0 touch-manipulation"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}

            <button
              type="button"
              disabled={!canProceed || savingStep}
              onClick={() => void handleNextOrFinish()}
              data-testid="tour-next-btn"
              className={`flex-1 inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold transition-all touch-manipulation ${
                canProceed && !savingStep
                  ? 'bg-[#EFECE4] text-[#111412] hover:bg-[#FAF7F0] active:scale-[0.99]'
                  : 'bg-[#1E2421] text-neutral-500 cursor-not-allowed'
              }`}
            >
              <span>
                {savingStep
                  ? 'Saving...'
                  : stepIdx === 5
                    ? 'Enter My Camp'
                    : 'Continue'}
              </span>
              {!savingStep && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
