import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Pencil,
  Plus,
  RotateCcw,
  X,
  Zap,
} from 'lucide-react';
import type { MonthlyGoal } from '../types/models';
import {
  addCalendarDays,
  addCalendarMonths,
  formatMonthTitle,
  getLocalMonthKey,
  parseLocalDateKey,
} from '../utils/dates';
import { GoalDrawer } from './GoalDrawer';
import { PillarBadge } from './PillarBadge';

interface CompassTabProps {
  currentMonthKey: string;
  todayKey: string;
  goals: MonthlyGoal[];
  onSaveGoal: (goal: MonthlyGoal) => Promise<void>;
  onToggleGoalDate: (goalId: string, dateKey: string) => Promise<void>;
}

const WEEKDAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

interface CalendarDayCell {
  day: number;
  dateKey: string;
  shortLabel: string;
}

function buildMonthCalendar(monthKey: string): {
  firstWeekday: number;
  days: CalendarDayCell[];
} {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const monthIndex = monthNum - 1;
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthShort = SHORT_MONTHS[monthIndex] ?? '';

  const days: CalendarDayCell[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    days.push({
      day,
      dateKey,
      shortLabel: `${monthShort} ${day}`,
    });
  }

  return { firstWeekday, days };
}

function formatLastDone(completedDates: string[], todayKey: string): string {
  if (completedDates.length === 0) return 'Not yet';
  const sorted = [...completedDates].sort();
  const latest = sorted[sorted.length - 1];
  if (latest === todayKey) return 'Today';
  if (latest === addCalendarDays(todayKey, -1)) return 'Yesterday';
  const parsed = parseLocalDateKey(latest);
  const monthShort = SHORT_MONTHS[parsed.getMonth()] ?? '';
  return `${monthShort} ${parsed.getDate()}`;
}

function triggerCheckHaptic(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(12);
    } catch {
      // Ignore restricted haptic contexts
    }
  }
}

export function CompassTab({
  currentMonthKey,
  todayKey,
  goals,
  onSaveGoal,
  onToggleGoalDate,
}: CompassTabProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<MonthlyGoal | null>(null);
  const [showOverwhelmNudge, setShowOverwhelmNudge] = useState(false);
  const [expandedSparks, setExpandedSparks] = useState<Record<string, boolean>>({});
  const [inlineSparkDraft, setInlineSparkDraft] = useState<Record<string, string>>({});

  const todayMonthKey = useMemo(() => getLocalMonthKey(todayKey), [todayKey]);
  const isViewingCurrentMonth = selectedMonth === todayMonthKey;

  const calendar = useMemo(() => buildMonthCalendar(selectedMonth), [selectedMonth]);

  const monthGoals = useMemo(
    () => goals.filter((g) => g.month === selectedMonth),
    [goals, selectedMonth]
  );

  const activeGoals = useMemo(
    () => monthGoals.filter((g) => g.active),
    [monthGoals]
  );

  const archivedGoals = useMemo(
    () => monthGoals.filter((g) => !g.active),
    [monthGoals]
  );

  const handleRequestNewGoal = () => {
    setEditingGoal(null);
    if (activeGoals.length >= 3) {
      setShowOverwhelmNudge(true);
    } else {
      setShowOverwhelmNudge(false);
      setDrawerOpen(true);
    }
  };

  const handleConfirmExtraGoal = () => {
    setShowOverwhelmNudge(false);
    setEditingGoal(null);
    setDrawerOpen(true);
  };

  const toggleSparkPanel = (goalId: string) => {
    setExpandedSparks((prev) => ({ ...prev, [goalId]: !prev[goalId] }));
  };

  const handleToggleDay = (goalId: string, dateKey: string) => {
    if (dateKey > todayKey) return;
    triggerCheckHaptic();
    void onToggleGoalDate(goalId, dateKey);
  };

  const handleAddInlineSpark = async (goal: MonthlyGoal) => {
    const raw = (inlineSparkDraft[goal.id] ?? '').trim();
    if (!raw) return;
    if (!goal.sparkActions.includes(raw)) {
      await onSaveGoal({
        ...goal,
        sparkActions: [...goal.sparkActions, raw],
      });
    }
    setInlineSparkDraft((prev) => ({ ...prev, [goal.id]: '' }));
  };

  const handleRemoveInlineSpark = async (goal: MonthlyGoal, spark: string) => {
    await onSaveGoal({
      ...goal,
      sparkActions: goal.sparkActions.filter((s) => s !== spark),
    });
  };

  return (
    <div className="space-y-5" data-tour="compass-goals">
      {/* Flattened Top Month Bar (no outer box-in-a-box) */}
      <header
        aria-label="Month selector and active goals summary"
        className="flex items-center justify-between gap-3 px-0.5"
      >
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => {
              setSelectedMonth((m) => addCalendarMonths(m, -1));
              setShowOverwhelmNudge(false);
            }}
            aria-label="Previous month"
            className="flex min-h-[40px] min-w-[36px] items-center justify-center rounded-full text-neutral-300 hover:bg-white/[0.08] hover:text-[#EFECE4] active:scale-95 transition-all touch-manipulation"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0 px-1">
            <h1 className="text-[17px] font-semibold tracking-tight text-[#EFECE4] leading-tight truncate">
              {formatMonthTitle(selectedMonth)}
            </h1>
            <p
              data-testid="active-arcs-counter"
              className="mt-0.5 font-mono text-xs tabular-nums text-neutral-400"
            >
              {activeGoals.length} / 3 active goals
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedMonth((m) => addCalendarMonths(m, 1));
              setShowOverwhelmNudge(false);
            }}
            aria-label="Next month"
            className="flex min-h-[40px] min-w-[36px] items-center justify-center rounded-full text-neutral-300 hover:bg-white/[0.08] hover:text-[#EFECE4] active:scale-95 transition-all touch-manipulation"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleRequestNewGoal}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#EFECE4] text-xs font-semibold text-[#111412] hover:bg-[#FAF7F0] active:scale-95 transition-all whitespace-nowrap shrink-0 touch-manipulation"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
          <span>New Goal</span>
        </button>
      </header>

      {/* Gentle Anti-Overwhelm Inline Nudge when attempting a 4th active goal */}
      {showOverwhelmNudge && (
        <div
          role="status"
          data-testid="compass-overwhelm-nudge"
          className="rounded-3xl border border-white/[0.12] bg-[#161B18] p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#E2A857] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-[#EFECE4]">
              More than 3 monthly goals usually adds friction—sure you want to add another?
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmExtraGoal}
              className="flex-1 min-h-[40px] px-3 rounded-2xl bg-[#EFECE4] text-xs font-semibold text-[#111412] hover:bg-[#FAF7F0] touch-manipulation"
            >
              Add anyway
            </button>
            <button
              type="button"
              onClick={() => setShowOverwhelmNudge(false)}
              className="flex-1 min-h-[40px] px-3 rounded-2xl bg-[#1E2421] text-xs font-medium text-neutral-300 hover:bg-[#262E2A] hover:text-[#EFECE4] touch-manipulation"
            >
              Keep 3 goals
            </button>
          </div>
        </div>
      )}

      {/* Active Monthly Goals List */}
      {activeGoals.length === 0 ? (
        <section className="rounded-3xl border border-white/[0.06] bg-[#161B18] px-6 py-9 text-center space-y-2.5">
          <p className="text-[15px] font-semibold text-[#EFECE4]">
            No monthly goals for {formatMonthTitle(selectedMonth)} yet
          </p>
          <p className="text-xs leading-relaxed text-neutral-400 max-w-xs mx-auto">
            Pick 1 to 3 steady monthly targets and attach 2-minute Sparks so you always have an easy way in.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleRequestNewGoal}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-full bg-[#EFECE4] text-xs font-semibold text-[#111412] hover:bg-[#FAF7F0] touch-manipulation"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create First Goal</span>
            </button>
          </div>
        </section>
      ) : (
        <ul className="space-y-4" data-testid="compass-goals-list">
          {activeGoals.map((goal) => {
            const isExpanded = Boolean(expandedSparks[goal.id]);
            const completedDates = Array.isArray(goal.completedDates) ? goal.completedDates : [];
            const completedSet = new Set(completedDates);
            const doneCount = Array.isArray(goal.completedDates)
              ? completedDates.length
              : goal.currentReps;
            const pct =
              goal.targetReps > 0
                ? Math.min(100, Math.round((doneCount / goal.targetReps) * 100))
                : 0;
            const isTodayDone = completedSet.has(todayKey);
            const lastDoneLabel = formatLastDone(completedDates, todayKey);

            return (
              <li
                key={goal.id}
                data-testid={`goal-card-${goal.id}`}
                className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-4"
              >
                {/* Clean Top Row: Full-width Title + Compact Edit/Archive icons on right */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5">
                        <PillarBadge pillar={goal.pillar} compact />
                      </div>
                      <h2 className="text-[15px] font-semibold text-[#EFECE4] leading-snug break-words">
                        {goal.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 -mt-1 -mr-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoal(goal);
                          setDrawerOpen(true);
                        }}
                        aria-label={`Edit ${goal.title}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.08] hover:text-[#EFECE4] touch-manipulation"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onSaveGoal({ ...goal, active: false })}
                        aria-label={`Archive ${goal.title}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.08] hover:text-[#EFECE4] touch-manipulation"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Slim Progress Bar + Summary & Clear Mark Today Pill cleanly below title */}
                  <div className="space-y-2.5">
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                      role="progressbar"
                      aria-label={`${goal.title} monthly progress`}
                      aria-valuenow={doneCount}
                      aria-valuemin={0}
                      aria-valuemax={goal.targetReps}
                    >
                      <div
                        className="h-full rounded-full bg-[#EFECE4] transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs tabular-nums text-neutral-400">
                        <strong className="font-semibold text-[#EFECE4]">{doneCount}</strong> /{' '}
                        {goal.targetReps} days · {pct}%
                      </span>

                      {isViewingCurrentMonth && (
                        <button
                          type="button"
                          onClick={() => handleToggleDay(goal.id, todayKey)}
                          aria-pressed={isTodayDone}
                          aria-label={
                            isTodayDone
                              ? `Uncheck today on ${goal.title}`
                              : `Check off today on ${goal.title}`
                          }
                          data-testid={`goal-today-btn-${goal.id}`}
                          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap touch-manipulation active:scale-95 ${
                            isTodayDone
                              ? 'bg-[#EFECE4] text-[#111412]'
                              : 'bg-[#1E2421] text-[#EFECE4] hover:bg-[#27302C]'
                          }`}
                        >
                          {isTodayDone ? (
                            <>
                              <span>Done Today</span>
                              <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.75} aria-hidden="true" />
                            </>
                          ) : (
                            <span>Mark Today</span>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* 7-Column Calendar Grid — directly inside Goal Card, no nested border cage */}
                <div
                  className="space-y-1.5"
                  role="group"
                  aria-label={`${formatMonthTitle(selectedMonth)} calendar for ${goal.title}`}
                  data-testid={`goal-calendar-${goal.id}`}
                >
                  <div className="grid grid-cols-7 gap-1.5 text-center" aria-hidden="true">
                    {WEEKDAY_HEADERS.map((letter, idx) => (
                      <span
                        key={`${letter}-${idx}`}
                        className="py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-neutral-500"
                      >
                        {letter}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {Array.from({ length: calendar.firstWeekday }, (_, idx) => (
                      <span
                        key={`spacer-${idx}`}
                        aria-hidden="true"
                        className="min-h-[36px]"
                      />
                    ))}

                    {calendar.days.map((cell) => {
                      const isFuture = cell.dateKey > todayKey;
                      const isToday = cell.dateKey === todayKey;
                      const isDone = completedSet.has(cell.dateKey);

                      let cellClass = '';
                      if (isFuture) {
                        cellClass =
                          'bg-transparent text-[#EFECE4] opacity-35 cursor-not-allowed';
                      } else if (isDone) {
                        cellClass = `bg-[#EFECE4] text-[#111412] font-bold hover:bg-[#FAF7F0] active:scale-95 ${
                          isToday
                            ? 'ring-2 ring-[#EFECE4]/70 ring-offset-2 ring-offset-[#161B18]'
                            : ''
                        }`;
                      } else if (isToday) {
                        cellClass =
                          'border-2 border-[#EFECE4] bg-[#1E2421] text-[#EFECE4] font-bold hover:bg-[#27302C] active:scale-95';
                      } else {
                        cellClass =
                          'bg-[#1E2421] text-neutral-300 font-medium hover:bg-[#27302C] hover:text-[#EFECE4] active:scale-95';
                      }

                      return (
                        <button
                          key={cell.dateKey}
                          type="button"
                          disabled={isFuture}
                          onClick={() => handleToggleDay(goal.id, cell.dateKey)}
                          aria-pressed={isDone}
                          aria-label={`${cell.shortLabel} for ${goal.title}: ${
                            isFuture
                              ? 'future day'
                              : isDone
                                ? 'checked off'
                                : isToday
                                  ? 'today, not checked off'
                                  : 'not checked off'
                          }`}
                          data-date={cell.dateKey}
                          data-state={
                            isFuture
                              ? 'future'
                              : isDone
                                ? 'done'
                                : isToday
                                  ? 'today'
                                  : 'past'
                          }
                          className={`relative flex min-h-[36px] w-full items-center justify-center rounded-xl font-mono text-xs tabular-nums transition-all touch-manipulation select-none ${cellClass}`}
                        >
                          <span>{cell.day}</span>
                          {isDone && (
                            <Check
                              className="absolute top-0.5 right-0.5 w-2.5 h-2.5 text-[#111412]"
                              strokeWidth={3}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Visual Summary Strip */}
                <p
                  data-testid={`goal-summary-${goal.id}`}
                  className="font-mono text-xs tabular-nums text-neutral-400"
                >
                  {doneCount} of {goal.targetReps} target days · Last done: {lastDoneLabel}
                </p>

                {/* Expandable Spark Pool */}
                <div className="pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleSparkPanel(goal.id)}
                    className="w-full flex items-center justify-between gap-2 min-h-[36px] text-left text-xs font-medium text-neutral-300 hover:text-[#EFECE4] touch-manipulation"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#E2A857]" aria-hidden="true" />
                      <span>Spark Pool</span>
                      <span className="font-mono tabular-nums text-neutral-500">
                        ({goal.sparkActions.length})
                      </span>
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-neutral-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-neutral-400" aria-hidden="true" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-2.5 space-y-2.5">
                      <p className="text-xs text-neutral-400">
                        The Helper deals from this pool when you&apos;re stuck.
                      </p>

                      {goal.sparkActions.length > 0 ? (
                        <ul className="space-y-1.5">
                          {goal.sparkActions.map((spark) => (
                            <li
                              key={spark}
                              className="flex items-center justify-between gap-2 rounded-2xl bg-[#1E2421] px-3.5 py-2.5 text-xs text-[#EFECE4]"
                            >
                              <span className="leading-snug">{spark}</span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveInlineSpark(goal, spark)}
                                aria-label={`Remove spark "${spark}" from ${goal.title}`}
                                className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.08] hover:text-[#EFECE4] touch-manipulation"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-neutral-500">
                          No sparks attached yet—add a 2-minute entry step below.
                        </p>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleAddInlineSpark(goal);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={inlineSparkDraft[goal.id] ?? ''}
                          onChange={(e) =>
                            setInlineSparkDraft((prev) => ({
                              ...prev,
                              [goal.id]: e.target.value,
                            }))
                          }
                          maxLength={80}
                          placeholder="Add a 2-minute spark action..."
                          aria-label={`Add spark action to ${goal.title}`}
                          className="flex-1 min-h-[42px] rounded-2xl border border-transparent bg-[#1E2421] px-3.5 text-base sm:text-xs text-[#EFECE4] placeholder:text-neutral-500 focus:border-[#EFECE4] focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label={`Save spark to ${goal.title}`}
                          className="min-h-[42px] px-4 rounded-2xl bg-[#EFECE4] text-xs font-semibold text-[#111412] hover:bg-[#FAF7F0] whitespace-nowrap touch-manipulation"
                        >
                          Add
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Archived Goals for Selected Month */}
      {archivedGoals.length > 0 && (
        <section aria-label="Archived monthly goals" className="space-y-2.5 pt-1">
          <h2 className="text-xs font-medium text-neutral-400 px-1">
            Archived ({archivedGoals.length})
          </h2>
          <ul className="space-y-2">
            {archivedGoals.map((goal) => {
              const savedCount = Array.isArray(goal.completedDates)
                ? goal.completedDates.length
                : goal.currentReps;
              return (
                <li
                  key={goal.id}
                  className="flex items-center justify-between gap-2.5 rounded-3xl border border-white/[0.06] bg-[#161B18] px-4 py-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PillarBadge pillar={goal.pillar} compact />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-neutral-300 truncate">{goal.title}</p>
                      <p className="font-mono text-[11px] tabular-nums text-neutral-500">
                        {savedCount} / {goal.targetReps} days saved
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSaveGoal({ ...goal, active: true })}
                    aria-label={`Restore ${goal.title}`}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full bg-[#1E2421] text-xs font-medium text-[#EFECE4] hover:bg-[#27302C] whitespace-nowrap shrink-0 touch-manipulation"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restore</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <GoalDrawer
        isOpen={drawerOpen}
        month={selectedMonth}
        editingGoal={editingGoal}
        onClose={() => {
          setDrawerOpen(false);
          setEditingGoal(null);
        }}
        onSave={onSaveGoal}
      />
    </div>
  );
}
