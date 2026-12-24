import { Bell, Moon, PhoneOff, X } from 'lucide-react';
import type { FiredNudgeEvent } from '../engine/notificationScheduler';

interface WellnessBannerProps {
  event: FiredNudgeEvent | null;
  isLabMode: boolean;
  onOpen: (event: FiredNudgeEvent) => void;
  onSnooze: (event: FiredNudgeEvent, minutes: 15) => void;
  onDismiss: () => void;
}

export function WellnessBanner({
  event,
  isLabMode,
  onOpen,
  onSnooze,
  onDismiss,
}: WellnessBannerProps) {
  if (!event) return null;

  const Icon =
    event.nudgeType === 'sleep'
      ? Moon
      : event.nudgeType === 'phoneoff'
        ? PhoneOff
        : Bell;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="wellness-banner"
      className={`shrink-0 border-b px-3.5 py-2.5 ${
        isLabMode
          ? 'border-[#333B4A] bg-[#161920] text-[#F1F5F9]'
          : 'border-[#344239] bg-[#1B211E] text-[#EFECE4]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
            isLabMode
              ? 'border-[#333B4A] bg-[#0E1014] text-[#F1F5F9]'
              : 'border-[#3B4B42] bg-[#131715] text-[#EFECE4]'
          }`}
        >
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold leading-tight truncate">{event.title}</p>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss wellness reminder"
              data-testid="banner-dismiss-btn"
              className="flex h-6 w-6 -mt-0.5 -mr-1 items-center justify-center rounded text-[#94A3B8] hover:text-[#F1F5F9] shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-0.5 text-[11px] leading-snug text-[#CBD3C9]">{event.body}</p>

          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpen(event)}
              data-testid="banner-open-btn"
              className="min-h-[30px] rounded-md border border-[#EFECE4] bg-[#EFECE4] px-2.5 text-[11px] font-semibold text-[#131715] hover:bg-white transition-colors"
            >
              Open
            </button>

            <button
              type="button"
              onClick={() => onSnooze(event, 15)}
              data-testid="banner-snooze-btn"
              className={`min-h-[30px] rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                isLabMode
                  ? 'border-[#333B4A] bg-[#0E1014] text-[#CBD5E1] hover:border-[#F1F5F9]'
                  : 'border-[#3B4B42] bg-[#131715] text-[#CBD3C9] hover:border-[#EFECE4]'
              }`}
            >
              Snooze 15m
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
