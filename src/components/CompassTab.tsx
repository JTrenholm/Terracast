import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  X,
  Zap,
} from 'lucide-react';
import type { MonthlyGoal } from '../types/models';
import { addCalendarMonths, formatMonthTitle } from '../utils/dates';
import { GoalDrawer } from './GoalDrawer';
import { PillarBadge } from './PillarBadge';

interface CompassTabProps {
  currentMonthKey: string;
  goals: MonthlyGoal[];
  onSaveGoal: (goal: MonthlyGoal) => Promise<void>;
  onAdjustGoalRep: (goalId: string, delta: 1 | -1) => Promise<void>;
}

export function CompassTab({
  currentMonthKey,
  goals,
  onSaveGoal,
  onAdjustGoalRep,
}: CompassTabProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<MonthlyGoal | null>(null);
  const [showOverwhelmNudge, setShowOverwhelmNudge] = useState(false);
  const [expandedSparks, setExpandedSparks] = useState<Record<string, boolean>>({});
  const [inlineSparkDraft, setInlineSparkDraft] = useState<Record<string, string>>({});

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
    <div className="space-y-4" data-tour="compass-goals">
      {/* Month Header & Active Arcs Counter */}
      <section
        aria-label="Month selector and active arcs summary"
        className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedMonth((m) => addCalendarMonths(m, -1));
              setShowOverwhelmNudge(false);
            }}
            aria-label="Previous month"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#313D36] bg-[#141916] text-[#EFECE4] hover:border-[#55665C] active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="text-center min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-[#EFECE4]">
              {formatMonthTitle(selectedMonth)}
            </h1>
            <p
              data-testid="active-arcs-counter"
              className="mt-0.5 font-mono text-xs tabular-nums text-[#CBD3C9]"
            >
              Active Arcs: {activeGoals.length} / 3
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedMonth((m) => addCalendarMonths(m, 1));
              setShowOverwhelmNudge(false);
            }}
            aria-label="Next month"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#313D36] bg-[#141916] text-[#EFECE4] hover:border-[#55665C] active:scale-95 transition-all"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#26302A]">
          <p className="text-xs text-[#A8B0A6]">
            1–3 calm monthly reps. Every rep adds +1 permanent growth.
          </p>
          <button
            type="button"
            onClick={handleRequestNewGoal}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#EFECE4] text-xs font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
            <span>New Goal</span>
          </button>
        </div>

        {/* Gentle Anti-Overwhelm Inline Nudge when attempting a 4th active arc */}
        {showOverwhelmNudge && (
          <div
            role="status"
            data-testid="compass-overwhelm-nudge"
            className="rounded-xl border-2 border-dashed border-[#EFECE4]/75 bg-[#141916] p-3.5 space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#E2A857] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-[#EFECE4]">
                More than 3 monthly arcs usually adds friction—sure you want to add another?
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmExtraGoal}
                className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#EFECE4] text-xs font-semibold text-[#131715] hover:bg-[#FAF7F0]"
              >
                Add anyway
              </button>
              <button
                type="button"
                onClick={() => setShowOverwhelmNudge(false)}
                className="flex-1 min-h-[40px] px-3 rounded-lg border border-[#35433B] text-xs font-medium text-[#CBD3C9] hover:border-[#EFECE4]"
              >
                Keep 3 arcs
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Active Monthly Goals List */}
      {activeGoals.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#36443B] bg-[#1B211E] px-5 py-8 text-center space-y-2.5">
          <p className="text-sm font-semibold text-[#EFECE4]">
            No monthly arcs for {formatMonthTitle(selectedMonth)} yet
          </p>
          <p className="text-xs leading-relaxed text-[#A8B0A6] max-w-xs mx-auto">
            Pick 1 to 3 steady monthly targets and attach 2-minute Sparks so you always have an easy way in.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleRequestNewGoal}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#EFECE4] text-xs font-semibold text-[#131715] hover:bg-[#FAF7F0]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create First Goal</span>
            </button>
          </div>
        </section>
      ) : (
        <ul className="space-y-3" data-testid="compass-goals-list">
          {activeGoals.map((goal) => {
            const isExpanded = Boolean(expandedSparks[goal.id]);
            const pct =
              goal.targetReps > 0
                ? Math.min(100, Math.round((goal.currentReps / goal.targetReps) * 100))
                : 0;
            const showSegmentedBlocks = goal.targetReps <= 16;

            return (
              <li
                key={goal.id}
                data-testid={`goal-card-${goal.id}`}
                className="rounded-2xl border border-[#2F3A34] bg-[#1B211E] p-4 space-y-3.5"
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <PillarBadge pillar={goal.pillar} compact />
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#EFECE4] leading-snug">
                        {goal.title}
                      </h2>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-[#CBD3C9]">
                        {goal.currentReps} / {goal.targetReps} reps · {pct}%
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGoal(goal);
                        setDrawerOpen(true);
                      }}
                      aria-label={`Edit ${goal.title}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#A8B0A6] hover:bg-[#242E28] hover:text-[#EFECE4]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSaveGoal({ ...goal, active: false })}
                      aria-label={`Archive ${goal.title}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#A8B0A6] hover:bg-[#242E28] hover:text-[#EFECE4]"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Segmented High-Contrast Rep Progress Bar */}
                {showSegmentedBlocks ? (
                  <div
                    className="grid gap-1"
                    style={{
                      gridTemplateColumns: `repeat(${goal.targetReps}, minmax(0, 1fr))`,
                    }}
                    role="progressbar"
                    aria-label={`${goal.title} rep progress`}
                    aria-valuenow={goal.currentReps}
                    aria-valuemin={0}
                    aria-valuemax={goal.targetReps}
                  >
                    {Array.from({ length: goal.targetReps }, (_, idx) => {
                      const filled = idx < goal.currentReps;
                      return (
                        <span
                          key={idx}
                          className={`h-3 rounded-[4px] transition-colors ${
                            filled
                              ? 'bg-[#EFECE4] border border-[#EFECE4]'
                              : 'bg-[#131715] border border-[#35433B]'
                          }`}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="h-3 w-full overflow-hidden rounded-md border border-[#35433B] bg-[#131715]"
                    role="progressbar"
                    aria-label={`${goal.title} rep progress`}
                    aria-valuenow={goal.currentReps}
                    aria-valuemin={0}
                    aria-valuemax={goal.targetReps}
                  >
                    <div
                      className="h-full bg-[#EFECE4] transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}

                {/* Rep Controls: Big +1 Rep CTA + small -1 undo */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onAdjustGoalRep(goal.id, 1)}
                    aria-label={`Add 1 rep to ${goal.title}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-xl bg-[#EFECE4] text-sm font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-[0.98] transition-all"
                  >
                    <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
                    <span>+1 Rep</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void onAdjustGoalRep(goal.id, -1)}
                    disabled={goal.currentReps <= 0}
                    aria-label={`Undo 1 rep on ${goal.title}`}
                    className="inline-flex items-center justify-center gap-1 min-h-[46px] min-w-[56px] px-3 rounded-xl border border-[#35433B] bg-[#141916] font-mono text-xs font-medium text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>1</span>
                  </button>
                </div>

                {/* Expandable Spark Pool */}
                <div className="pt-1 border-t border-[#26302A]">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleSparkPanel(goal.id)}
                    className="w-full flex items-center justify-between gap-2 min-h-[40px] text-left text-xs font-medium text-[#CBD3C9] hover:text-[#EFECE4]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#E2A857]" aria-hidden="true" />
                      <span>Spark Pool</span>
                      <span className="font-mono tabular-nums text-[#8E988E]">
                        ({goal.sparkActions.length})
                      </span>
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-[#A8B0A6]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#A8B0A6]" aria-hidden="true" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-2 space-y-2.5">
                      <p className="text-[11px] text-[#A8B0A6]">
                        The Helper deals from this pool when you&apos;re stuck.
                      </p>

                      {goal.sparkActions.length > 0 ? (
                        <ul className="space-y-1.5">
                          {goal.sparkActions.map((spark) => (
                            <li
                              key={spark}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[#2D3831] bg-[#141916] px-3 py-2 text-xs text-[#EFECE4]"
                            >
                              <span className="leading-snug">{spark}</span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveInlineSpark(goal, spark)}
                                aria-label={`Remove spark "${spark}" from ${goal.title}`}
                                className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-[#A8B0A6] hover:bg-[#242E28] hover:text-[#EFECE4]"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[#8E988E]">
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
                          className="flex-1 min-h-[42px] rounded-xl border border-[#35433B] bg-[#131715] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label={`Save spark to ${goal.title}`}
                          className="min-h-[42px] px-3 rounded-xl bg-[#EFECE4] text-xs font-semibold text-[#131715] hover:bg-[#FAF7F0] whitespace-nowrap"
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
        <section aria-label="Archived monthly goals" className="space-y-2 pt-1">
          <h2 className="text-xs font-medium text-[#8E988E] px-1">
            Archived ({archivedGoals.length})
          </h2>
          <ul className="space-y-2">
            {archivedGoals.map((goal) => (
              <li
                key={goal.id}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-[#28322C] bg-[#161C19] px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PillarBadge pillar={goal.pillar} compact />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#A8B0A6] truncate">{goal.title}</p>
                    <p className="font-mono text-[11px] tabular-nums text-[#768077]">
                      {goal.currentReps} / {goal.targetReps} reps saved
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onSaveGoal({ ...goal, active: true })}
                  aria-label={`Restore ${goal.title}`}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-[#35433B] text-xs font-medium text-[#EFECE4] hover:border-[#EFECE4] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restore</span>
                </button>
              </li>
            ))}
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
