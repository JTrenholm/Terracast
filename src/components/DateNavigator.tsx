import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addCalendarDays, formatHeaderDate } from '../utils/dates';

interface DateNavigatorProps {
  selectedDate: string;
  todayKey: string;
  onChangeDate: (dateKey: string) => void;
}

export function DateNavigator({
  selectedDate,
  todayKey,
  onChangeDate,
}: DateNavigatorProps) {
  const isToday = selectedDate >= todayKey;
  const formatted = formatHeaderDate(selectedDate, todayKey);

  return (
    <div className="flex items-center gap-0.5" aria-label="Date navigation">
      <button
        type="button"
        onClick={() => onChangeDate(addCalendarDays(selectedDate, -1))}
        className="flex min-h-[44px] min-w-[40px] items-center justify-center rounded-xl text-[#CBD3C9] hover:bg-[#1B211E] hover:text-[#EFECE4] active:scale-95 transition-all"
        aria-label="Previous day"
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => {
          if (!isToday) onChangeDate(todayKey);
        }}
        disabled={isToday}
        title={isToday ? 'Viewing today' : 'Return to today'}
        className={`min-h-[44px] px-2 rounded-xl text-xs font-medium tracking-wide whitespace-nowrap transition-colors ${
          isToday
            ? 'text-[#EFECE4] cursor-default'
            : 'text-[#E2A857] underline underline-offset-4 hover:bg-[#1B211E] cursor-pointer'
        }`}
        aria-label={isToday ? `Selected date: ${formatted}` : `Selected date: ${formatted}. Tap to jump to today`}
      >
        {formatted}
      </button>

      <button
        type="button"
        onClick={() => {
          if (!isToday) {
            onChangeDate(addCalendarDays(selectedDate, 1));
          }
        }}
        disabled={isToday}
        className={`flex min-h-[44px] min-w-[40px] items-center justify-center rounded-xl transition-all ${
          isToday
            ? 'text-[#48524B] cursor-not-allowed'
            : 'text-[#CBD3C9] hover:bg-[#1B211E] hover:text-[#EFECE4] active:scale-95'
        }`}
        aria-label="Next day"
      >
        <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
