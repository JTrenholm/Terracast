import { useEffect, useState } from 'react';
import { Check, Moon, PhoneOff, X } from 'lucide-react';

export type CurtainMode = 'phone_off' | 'sleep_winddown';

interface WellnessCurtainProps {
  mode: CurtainMode | null;
  vibrateEnabled: boolean;
  sleepHabitId: string | null;
  sleepHabitCompletedToday: boolean;
  todayHasVitalsLogged: boolean;
  hasEarlyWindDownTagToday: boolean;
  onToggleSleepHabit: (habitId: string) => Promise<void>;
  onAddEarlyWindDownTag: () => Promise<void>;
  onQuickCheckIn: () => void;
  onSnooze: (minutes: 15) => void;
  onClose: () => void;
}

export function WellnessCurtain({
  mode,
  vibrateEnabled,
  sleepHabitId,
  sleepHabitCompletedToday,
  todayHasVitalsLogged,
  hasEarlyWindDownTagToday,
  onToggleSleepHabit,
  onAddEarlyWindDownTag,
  onQuickCheckIn,
  onSnooze,
  onClose,
}: WellnessCurtainProps) {
  const [tagWindDown, setTagWindDown] = useState(false);
  const [closingState, setClosingState] = useState(false);

  // Reset local curtain state cleanly each time a new mode opens
  useEffect(() => {
    if (mode) {
      setTagWindDown(false);
      setClosingState(false);
    }
  }, [mode]);

  // Auto-dismiss after calm 3-second lock-screen confirmation
  useEffect(() => {
    if (!closingState) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [closingState, onClose]);

  if (!mode) return null;

  const isSleep = mode === 'sleep_winddown';
  const Icon = isSleep ? Moon : PhoneOff;
  const headline = isSleep ? 'Sleep Wind-Down' : 'Time to step off your phone';
  const terrariumNote = isSleep
    ? 'The cabin hearth is banked for the night.'
    : 'Camp lanterns are dimming across the ridge.';

  const handleGoodnight = async () => {
    if (tagWindDown && !hasEarlyWindDownTagToday) {
      await onAddEarlyWindDownTag();
    }
    if (vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([45]);
      } catch {
        // Ignore haptic restriction
      }
    }
    setClosingState(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={headline}
      data-testid="wellness-curtain"
      data-curtain-mode={mode}
      className="fixed inset-0 z-50 flex justify-center bg-[#0B0D0C] text-[#EFECE4]"
    >
      <div className="relative flex h-full w-full max-w-[480px] flex-col items-center justify-center px-6 py-8">
        {/* Subtle escape dismiss in top-right */}
        {!closingState && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wind-down curtain"
            data-testid="curtain-close-btn"
            className="absolute top-4 right-4 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#242B27] bg-[#121614] text-[#9AA49C] hover:border-[#EFECE4] hover:text-[#EFECE4] transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <div className="w-full max-w-[360px] flex flex-col items-center text-center space-y-6">
        {closingState ? (
          <div
            data-testid="curtain-closing-state"
            className="space-y-4 py-8"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#EFECE4] bg-[#141916]">
              <Check className="w-6 h-6 text-[#EFECE4]" strokeWidth={2.5} aria-hidden="true" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-[#EFECE4]">
              You&apos;re all set.
            </h2>
            <p className="text-sm text-[#A8B0A6]">Lock your screen now.</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#2C3630] px-4 text-xs text-[#9AA49C] hover:text-[#EFECE4]"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Minimal Icon + Headline + Calm Terrarium Note */}
            <div className="space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#35423A] bg-[#131715]">
                <Icon className="w-6 h-6 text-[#EFECE4]" strokeWidth={1.8} aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-[#EFECE4]">
                  {headline}
                </h2>
                <p className="text-sm text-[#A8B0A6] leading-relaxed">{terrariumNote}</p>
              </div>
            </div>

            {/* Optional 10-Second Closure Strip (never forced) */}
            <div className="w-full space-y-2 text-left">
              {sleepHabitId && !sleepHabitCompletedToday && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={sleepHabitCompletedToday}
                  data-testid="curtain-sleep-habit-btn"
                  onClick={() => void onToggleSleepHabit(sleepHabitId)}
                  className="w-full flex items-center gap-3 min-h-[48px] rounded-xl border border-[#2E3832] bg-[#131715] px-3.5 py-2.5 text-left hover:border-[#EFECE4] transition-colors"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 border-[#7E8A81] bg-[#0B0D0C]" />
                  <span className="text-xs font-medium text-[#EFECE4]">
                    Mark Sleep Window Intention
                  </span>
                </button>
              )}

              {sleepHabitId && sleepHabitCompletedToday && (
                <div
                  data-testid="curtain-sleep-habit-done"
                  className="w-full flex items-center gap-3 min-h-[44px] rounded-xl border-2 border-[#EFECE4] bg-[#181E1B] px-3.5 py-2"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#EFECE4] text-[#0B0D0C]">
                    <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span className="text-xs font-semibold text-[#EFECE4]">
                    Sleep Window logged for today
                  </span>
                </div>
              )}

              {!hasEarlyWindDownTagToday && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={tagWindDown}
                  data-testid="curtain-winddown-tag-toggle"
                  onClick={() => setTagWindDown((v) => !v)}
                  className={`w-full flex items-center gap-3 min-h-[44px] rounded-xl border px-3.5 py-2 text-left transition-colors ${
                    tagWindDown
                      ? 'border-2 border-[#EFECE4] bg-[#181E1B]'
                      : 'border-[#252D28] bg-[#111513] hover:border-[#49574E]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 ${
                      tagWindDown
                        ? 'border-[#EFECE4] bg-[#EFECE4] text-[#0B0D0C]'
                        : 'border-[#5D6960] bg-[#0B0D0C]'
                    }`}
                  >
                    {tagWindDown && <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />}
                  </span>
                  <span className="text-xs text-[#CBD3C9]">
                    Tag today <span className="font-mono text-[#EFECE4]">early-wind-down</span>
                  </span>
                </button>
              )}
            </div>

            {/* Primary Exit Actions */}
            <div className="w-full space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleGoodnight()}
                data-testid="curtain-goodnight-btn"
                className="w-full min-h-[50px] rounded-xl border-2 border-[#EFECE4] bg-[#EFECE4] px-5 text-sm font-semibold text-[#0B0D0C] hover:bg-white active:scale-[0.99] transition-all"
              >
                Phone Down — Goodnight
              </button>

              <button
                type="button"
                onClick={() => onSnooze(15)}
                data-testid="curtain-snooze-btn"
                className="w-full min-h-[44px] rounded-xl border border-[#3B4740] bg-[#121614] px-4 text-xs font-medium text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4] transition-colors"
              >
                Snooze 15 min
              </button>

              {!todayHasVitalsLogged && (
                <button
                  type="button"
                  onClick={onQuickCheckIn}
                  data-testid="curtain-quick-checkin-btn"
                  className="inline-flex min-h-[36px] items-center justify-center px-3 text-xs text-[#A8B0A6] underline underline-offset-4 hover:text-[#EFECE4]"
                >
                  Quick 10-sec check-in first
                </button>
              )}
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
