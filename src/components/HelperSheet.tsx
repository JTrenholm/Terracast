import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BatteryLow,
  Check,
  Footprints,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Timer,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  analyzeLast72Hours,
  dealHelperHand,
  type HelperCard,
  type HelperCardKind,
  type TriageState,
} from '../engine/triage';
import type { DailyLog, Habit, MonthlyGoal } from '../types/models';
import { PillarBadge } from './PillarBadge';

interface HelperSheetProps {
  isOpen: boolean;
  anchorDate: string;
  todayKey: string;
  logsByDate: Map<string, DailyLog>;
  habits: Habit[];
  goals: MonthlyGoal[];
  onClose: () => void;
  onRecordUnstickWin: () => Promise<void>;
  onCheckOffGoalToday: (goalId: string) => Promise<void>;
}

type SheetStep = 'triage' | 'hand' | 'win';

const TRIAGE_OPTIONS: Array<{
  state: TriageState;
  title: string;
  subtitle: string;
  icon: typeof Footprints;
}> = [
  {
    state: 'cant_start',
    title: "Can't Start",
    subtitle: 'Frozen before step one',
    icon: Footprints,
  },
  {
    state: 'drained',
    title: 'Drained',
    subtitle: 'Low battery, heavy',
    icon: BatteryLow,
  },
  {
    state: 'restless',
    title: 'Restless',
    subtitle: 'Scattered, noisy head',
    icon: Wind,
  },
  {
    state: 'overwhelmed',
    title: 'Overwhelmed',
    subtitle: 'Too much at once',
    icon: Layers,
  },
];

const CARD_ICONS: Record<HelperCardKind, typeof Zap> = {
  spark: Zap,
  steady: Timer,
  reset: Wind,
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HelperSheet({
  isOpen,
  anchorDate,
  todayKey,
  logsByDate,
  habits,
  goals,
  onClose,
  onRecordUnstickWin,
  onCheckOffGoalToday,
}: HelperSheetProps) {
  const [step, setStep] = useState<SheetStep>('triage');
  const [triageState, setTriageState] = useState<TriageState | null>(null);
  const [seedOffset, setSeedOffset] = useState(0);
  const [focusedCard, setFocusedCard] = useState<HelperCard | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [completedCard, setCompletedCard] = useState<HelperCard | null>(null);
  const [repAwarded, setRepAwarded] = useState(false);

  // Reset sheet flow cleanly whenever opened
  useEffect(() => {
    if (isOpen) {
      setStep('triage');
      setTriageState(null);
      setSeedOffset(0);
      setFocusedCard(null);
      setSecondsLeft(0);
      setTimerRunning(false);
      setCompletedCard(null);
      setRepAwarded(false);
    }
  }, [isOpen]);

  // Countdown timer tick
  useEffect(() => {
    if (!timerRunning || secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate?.([20, 40, 20]);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, secondsLeft]);

  const diagnosis = useMemo(
    () => analyzeLast72Hours(logsByDate, habits, anchorDate),
    [logsByDate, habits, anchorDate]
  );

  const dealtCards = useMemo(() => {
    if (!triageState) return null;
    return dealHelperHand(triageState, diagnosis, goals, anchorDate, seedOffset);
  }, [triageState, diagnosis, goals, anchorDate, seedOffset]);

  if (!isOpen) return null;

  const handleSelectTriage = (state: TriageState) => {
    setTriageState(state);
    setSeedOffset(0);
    setFocusedCard(null);
    setTimerRunning(false);
    setStep('hand');
  };

  const handleSelectCard = (card: HelperCard) => {
    setFocusedCard(card);
    setSecondsLeft(card.timerSeconds);
    setTimerRunning(false);
  };

  const handleCompleteCard = async (card: HelperCard) => {
    setTimerRunning(false);
    setCompletedCard(card);
    setRepAwarded(false);
    setStep('win');

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.([15, 40, 15]);
    }
    await onRecordUnstickWin();
  };

  const completedSourceGoal = completedCard?.sourceGoalId
    ? goals.find((g) => g.id === completedCard.sourceGoalId) ?? null
    : null;
  const isGoalCheckedOffToday = Boolean(
    completedSourceGoal?.completedDates?.includes(todayKey)
  );
  const goalDoneToday = isGoalCheckedOffToday || repAwarded;

  const handleCheckOffGoalForToday = async () => {
    if (!completedCard?.sourceGoalId || goalDoneToday) return;
    setRepAwarded(true);
    await onCheckOffGoalToday(completedCard.sourceGoalId);
  };

  const handleBack = () => {
    if (step === 'hand' && focusedCard) {
      setTimerRunning(false);
      setFocusedCard(null);
      return;
    }
    if (step === 'hand') {
      setStep('triage');
      setTriageState(null);
      return;
    }
    if (step === 'win') {
      onClose();
    }
  };

  const showBack = step === 'hand';
  const headerTitle =
    step === 'triage'
      ? 'Stuck or feeling off?'
      : step === 'hand'
        ? focusedCard
          ? focusedCard.badgeLabel
          : 'Your 3-Card Hand'
        : 'Inertia Broken';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/82"
      role="dialog"
      aria-modal="true"
      aria-label="Stuck or feeling off helper"
      data-testid="helper-sheet"
    >
      <div className="w-full max-w-[480px] max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#35433B] bg-[#141916] text-[#EFECE4] shadow-2xl">
        {/* Mobile drag handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-[#4A5850]" aria-hidden="true" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#29332D]">
          <div className="flex items-center gap-1 min-w-0">
            {showBack && (
              <button
                type="button"
                onClick={handleBack}
                aria-label="Back"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#EFECE4] hover:bg-[#222B26]"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="text-base font-semibold tracking-tight text-[#EFECE4] truncate px-1">
              {headerTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close helper"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#CBD3C9] hover:bg-[#222B26] hover:text-[#EFECE4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* STEP 1: 10-Second Triage */}
          {step === 'triage' && (
            <div className="space-y-4">
              <p className="text-sm text-[#CBD3C9] leading-relaxed">
                Pick the closest fit right now. No judgment—just one tiny move to shift gears.
              </p>

              <div className="grid grid-cols-2 gap-3" data-testid="triage-grid">
                {TRIAGE_OPTIONS.map(({ state, title, subtitle, icon: Icon }) => (
                  <button
                    key={state}
                    type="button"
                    onClick={() => handleSelectTriage(state)}
                    className="flex flex-col items-start justify-between min-h-[116px] p-4 rounded-2xl border border-[#35433B] bg-[#1B211E] text-left hover:border-[#EFECE4] active:scale-[0.98] transition-all"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#3D4B42] bg-[#141916] text-[#EFECE4]">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="mt-3">
                      <p className="text-sm font-semibold text-[#EFECE4]">{title}</p>
                      <p className="mt-0.5 text-xs text-[#A8B0A6] leading-snug">{subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* STEP 2: 72-Hour Readout + Hand of 3 Cards (or Expanded Focus View) */}
          {step === 'hand' && dealtCards && !focusedCard && (
            <div className="space-y-4">
              {/* Compact 72-Hour Diagnosis Card */}
              <section
                aria-label="72-hour pattern readout"
                data-testid="helper-diagnosis-card"
                className="rounded-2xl border border-[#35433B] bg-[#1B211E] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#EFECE4]">
                    72-Hour Readout · {diagnosis.label}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#D5DBD2]">{diagnosis.headline}</p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {diagnosis.evidence.map((ev) => (
                    <span
                      key={ev}
                      className="inline-flex items-center rounded-md border border-[#46564C] bg-[#141916] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#EFECE4]"
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              </section>

              {/* Hand Header + Re-deal */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <p className="text-xs font-medium text-[#A8B0A6]">
                  Tap one card to start—even 2 minutes counts.
                </p>
                <button
                  type="button"
                  onClick={() => setSeedOffset((n) => n + 1)}
                  data-testid="helper-redeal-button"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#3A483F] bg-[#1B211E] text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4] active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Re-deal</span>
                </button>
              </div>

              {/* 3 Dealt Cards */}
              <div className="space-y-3" data-testid="helper-cards-list">
                {dealtCards.map((card) => {
                  const Icon = CARD_ICONS[card.kind];
                  return (
                    <button
                      key={card.id}
                      type="button"
                      data-testid={`helper-card-${card.kind}`}
                      onClick={() => handleSelectCard(card)}
                      className={`w-full text-left rounded-2xl p-4 space-y-2.5 transition-all active:scale-[0.99] ${
                        card.recommended
                          ? 'border-2 border-[#EFECE4] bg-[#202823]'
                          : 'border border-[#323E37] bg-[#1B211E] hover:border-[#5D6E64]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#4A5850] bg-[#141916] px-2 py-1 font-mono text-[11px] font-semibold text-[#EFECE4]">
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{card.badgeLabel}</span>
                        </span>

                        {card.recommended && (
                          <span className="inline-flex items-center rounded-md bg-[#EFECE4] px-2 py-0.5 text-[11px] font-semibold text-[#131715]">
                            Recommended
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-[#EFECE4]">{card.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#CBD3C9]">
                          {card.action}
                        </p>
                      </div>

                      {card.sourceGoalTitle && card.sourceGoalPillar && (
                        <div className="flex items-center gap-2 pt-1">
                          <PillarBadge pillar={card.sourceGoalPillar} compact />
                          <span className="text-[11px] text-[#A8B0A6] truncate">
                            From Compass · {card.sourceGoalTitle}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2B: Inline Focus View with Countdown Timer */}
          {step === 'hand' && focusedCard && (
            <div className="space-y-5 py-1" data-testid="helper-focus-view">
              <div className="rounded-2xl border-2 border-[#EFECE4] bg-[#1B211E] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EFECE4] px-2.5 py-1 font-mono text-xs font-semibold text-[#131715]">
                    {focusedCard.badgeLabel}
                  </span>
                  {focusedCard.sourceGoalPillar && (
                    <PillarBadge pillar={focusedCard.sourceGoalPillar} compact />
                  )}
                </div>

                <h3 className="text-base font-semibold text-[#EFECE4] leading-snug">
                  {focusedCard.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#D5DBD2]">{focusedCard.action}</p>
              </div>

              {/* Optional Countdown Timer */}
              <div className="rounded-2xl border border-[#323E37] bg-[#1B211E] p-5 text-center space-y-4">
                <p className="text-xs font-medium text-[#A8B0A6]">Optional bounded timer</p>
                <p
                  data-testid="helper-timer-display"
                  className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-[#EFECE4]"
                >
                  {formatClock(secondsLeft)}
                </p>
                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (secondsLeft === 0) {
                        setSecondsLeft(focusedCard.timerSeconds);
                      }
                      setTimerRunning((r) => !r);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-xl border-2 border-[#EFECE4] bg-[#141916] text-xs font-semibold text-[#EFECE4] hover:bg-[#232C27]"
                  >
                    {timerRunning ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{secondsLeft < focusedCard.timerSeconds && secondsLeft > 0 ? 'Resume' : 'Start Timer'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(focusedCard.timerSeconds);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[#35433B] bg-[#141916] text-xs font-medium text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleCompleteCard(focusedCard)}
                data-testid="helper-done-button"
                className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-5 rounded-xl bg-[#EFECE4] text-sm font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-[0.99] transition-all"
              >
                <Check className="w-4 h-4" strokeWidth={2.75} aria-hidden="true" />
                <span>Done — Inertia Broken</span>
              </button>
            </div>
          )}

          {/* STEP 3: Guilt-Free Win Confirmation */}
          {step === 'win' && completedCard && (
            <div className="space-y-5 py-3 text-center" data-testid="helper-win-view">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFECE4] text-[#131715]">
                <Check className="w-7 h-7" strokeWidth={2.75} aria-hidden="true" />
              </div>

              <div className="space-y-2 max-w-xs mx-auto">
                <h3 className="text-lg font-semibold text-[#EFECE4] tracking-tight">
                  Inertia broken.
                </h3>
                <p className="text-sm leading-relaxed text-[#CBD3C9]">
                  Inertia broken. Your terrarium grew a little. Stop here guilt-free, or keep
                  rolling.
                </p>
                <p className="font-mono text-xs tabular-nums text-[#A8B0A6]">
                  +2 permanent city growth points added
                </p>
              </div>

              {completedCard.sourceGoalId && completedCard.sourceGoalTitle && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCheckOffGoalForToday()}
                    disabled={goalDoneToday}
                    data-testid="helper-award-rep-button"
                    className={`w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl text-sm font-semibold transition-all touch-manipulation ${
                      goalDoneToday
                        ? 'border border-[#46564C] bg-[#1B211E] text-[#A8B0A6] cursor-default'
                        : 'border-2 border-[#EFECE4] bg-[#1B211E] text-[#EFECE4] hover:bg-[#242E28]'
                    }`}
                  >
                    {goalDoneToday ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Already checked off for today ✓</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Check off Today on {completedCard.sourceGoalTitle}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[48px] rounded-xl bg-[#EFECE4] text-sm font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-[0.99] transition-all"
              >
                Back to Today
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
