import { useState } from 'react';
import { AlertTriangle, Archive, Check, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { formatMinutesToTime12, parseTimeToMinutes } from '../engine/vitality';
import type {
  Habit,
  HabitInputType,
  HabitTargetDirection,
  HabitTrackerConfig,
  Pillar,
} from '../types/models';
import { PILLAR_INFO, PillarBadge } from './PillarBadge';

interface ManageHabitsDrawerProps {
  isOpen: boolean;
  habits: Habit[];
  onClose: () => void;
  onAddHabit: (label: string, pillar: Pillar, config?: HabitTrackerConfig) => Promise<void>;
  onRenameHabit: (id: string, label: string) => Promise<void>;
  onUpdateHabit?: (habit: Habit) => Promise<void>;
  onToggleArchiveHabit: (id: string, active: boolean) => Promise<void>;
}

const PILLARS: Pillar[] = ['physical', 'mental', 'spiritual'];
const INPUT_TYPES: ReadonlyArray<{ id: HabitInputType; label: string }> = [
  { id: 'check', label: 'Yes / No' },
  { id: 'number', label: 'Number' },
  { id: 'time', label: 'Time' },
];

function summarizeTrackerMeta(habit: Habit): string | null {
  const inputType = habit.inputType ?? 'check';
  if (inputType === 'check') return null;
  if (inputType === 'number') {
    const unit = habit.unit?.trim() || '';
    const hasTarget =
      habit.targetValue !== undefined &&
      habit.targetValue !== '' &&
      Number.isFinite(Number(habit.targetValue));
    if (hasTarget) {
      const dir = habit.targetDirection === 'at_most' ? '≤' : '≥';
      return `Number · ${dir} ${habit.targetValue}${unit ? ` ${unit}` : ''}`;
    }
    return unit ? `Number (${unit})` : 'Number';
  }
  const mins = typeof habit.targetValue === 'string' ? parseTimeToMinutes(habit.targetValue) : null;
  if (mins !== null) {
    const dir = habit.targetDirection === 'at_least' ? 'after' : 'by';
    return `Time · ${dir} ${formatMinutesToTime12(mins)}`;
  }
  return 'Time';
}

export function ManageHabitsDrawer({
  isOpen,
  habits,
  onClose,
  onAddHabit,
  onRenameHabit,
  onUpdateHabit,
  onToggleArchiveHabit,
}: ManageHabitsDrawerProps) {
  const [newLabel, setNewLabel] = useState('');
  const [newPillar, setNewPillar] = useState<Pillar>('physical');
  const [newInputType, setNewInputType] = useState<HabitInputType>('check');
  const [newUnit, setNewUnit] = useState('');
  const [newTargetValue, setNewTargetValue] = useState('');
  const [newTargetDir, setNewTargetDir] = useState<HabitTargetDirection>('at_least');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [editingInputType, setEditingInputType] = useState<HabitInputType>('check');
  const [editingUnit, setEditingUnit] = useState('');
  const [editingTargetValue, setEditingTargetValue] = useState('');
  const [editingTargetDir, setEditingTargetDir] = useState<HabitTargetDirection>('at_least');
  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeHabits = habits.filter((h) => h.active);
  const archivedHabits = habits.filter((h) => !h.active);
  const exceedsGuardrail = activeHabits.length > 7;

  const handleSelectNewType = (type: HabitInputType) => {
    setNewInputType(type);
    setNewTargetValue('');
    setNewTargetDir(type === 'time' ? 'at_most' : 'at_least');
    if (type !== 'number') setNewUnit('');
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) {
      setFormError('Enter a short habit name.');
      return;
    }
    setFormError(null);

    let parsedTarget: number | string | undefined;
    if (newInputType === 'number' && newTargetValue.trim() !== '') {
      const num = Number(newTargetValue);
      if (Number.isFinite(num) && num >= 0) parsedTarget = num;
    } else if (newInputType === 'time' && newTargetValue.trim() !== '') {
      parsedTarget = newTargetValue.trim();
    }

    await onAddHabit(trimmed, newPillar, {
      inputType: newInputType,
      unit: newInputType === 'number' ? newUnit.trim() || undefined : undefined,
      targetValue: parsedTarget,
      targetDirection: parsedTarget !== undefined ? newTargetDir : undefined,
    });
    setNewLabel('');
    setNewInputType('check');
    setNewUnit('');
    setNewTargetValue('');
    setNewTargetDir('at_least');
  };

  const startEditing = (habit: Habit) => {
    const type = habit.inputType ?? 'check';
    setEditingId(habit.id);
    setEditingLabel(habit.label);
    setEditingInputType(type);
    setEditingUnit(habit.unit ?? '');
    setEditingTargetValue(habit.targetValue !== undefined ? String(habit.targetValue) : '');
    setEditingTargetDir(habit.targetDirection ?? (type === 'time' ? 'at_most' : 'at_least'));
  };

  const commitEdit = async (habit: Habit) => {
    const trimmed = editingLabel.trim();
    if (!trimmed) return;

    if (onUpdateHabit) {
      let parsedTarget: number | string | undefined;
      if (editingInputType === 'number' && editingTargetValue.trim() !== '') {
        const num = Number(editingTargetValue);
        if (Number.isFinite(num) && num >= 0) parsedTarget = num;
      } else if (editingInputType === 'time' && editingTargetValue.trim() !== '') {
        parsedTarget = editingTargetValue.trim();
      }

      const updated: Habit = {
        id: habit.id,
        label: trimmed,
        pillar: habit.pillar,
        active: habit.active,
        createdAt: habit.createdAt,
        ...(editingInputType !== 'check' ? { inputType: editingInputType } : {}),
        ...(editingInputType === 'number' && editingUnit.trim() ? { unit: editingUnit.trim() } : {}),
        ...(editingInputType !== 'check' && parsedTarget !== undefined
          ? { targetValue: parsedTarget, targetDirection: editingTargetDir }
          : {}),
      };
      await onUpdateHabit(updated);
    } else {
      await onRenameHabit(habit.id, trimmed);
    }
    setEditingId(null);
    setEditingLabel('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Habits"
    >
      <div className="w-full max-w-[480px] max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#323E37] bg-[#161C19] text-[#EFECE4] shadow-2xl">
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-[#4A5850]" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#29332D]">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#EFECE4]">
              Manage Habits
            </h2>
            <p className="text-xs text-[#A8B0A6] font-mono tabular-nums">
              {activeHabits.length} active · {archivedHabits.length} archived
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#CBD3C9] hover:bg-[#242E28] hover:text-[#EFECE4] transition-colors touch-manipulation"
            aria-label="Close Manage Habits"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {exceedsGuardrail && (
            <div
              role="status"
              data-testid="habit-guardrail-warning"
              className="flex items-start gap-2.5 rounded-xl border-2 border-dashed border-[#EFECE4]/70 bg-[#1B211E] px-3.5 py-3 text-xs leading-relaxed text-[#EFECE4]"
            >
              <AlertTriangle className="w-4 h-4 text-[#E2A857] shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                You currently have <span className="font-mono font-semibold">{activeHabits.length}</span> active
                habits. Keeping 7 or fewer protects consistency and keeps daily check-ins calm.
              </p>
            </div>
          )}

          <form onSubmit={handleAdd} className="space-y-3 rounded-xl border border-[#2D3831] bg-[#1B211E] p-3.5">
            <label htmlFor="new-habit-input" className="block text-xs font-medium text-[#CBD3C9]">
              Add a daily habit or tracker
            </label>
            <div className="flex gap-2">
              <input
                id="new-habit-input"
                type="text"
                value={newLabel}
                onChange={(e) => {
                  setNewLabel(e.target.value);
                  if (formError) setFormError(null);
                }}
                maxLength={60}
                placeholder={
                  newInputType === 'number'
                    ? 'e.g., Sleep Hours'
                    : newInputType === 'time'
                      ? 'e.g., Wake Time'
                      : 'e.g., Morning sunlight walk'
                }
                className="flex-1 min-h-[44px] rounded-xl border border-[#35433B] bg-[#131715] px-3 text-base sm:text-sm text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#EFECE4] text-xs font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-95 transition-all whitespace-nowrap shrink-0 touch-manipulation"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {formError && <p className="text-xs text-[#EFECE4]">{formError}</p>}

            {/* Pillar Selector */}
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Habit pillar">
              {PILLARS.map((pillarId) => {
                const info = PILLAR_INFO[pillarId];
                const Icon = info.icon;
                const selected = newPillar === pillarId;
                return (
                  <button
                    key={pillarId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setNewPillar(pillarId)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-xs transition-colors whitespace-nowrap touch-manipulation ${
                      selected
                        ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715] font-semibold'
                        : 'border border-[#313D36] bg-[#131715] text-[#B8C0B6] font-medium hover:text-[#EFECE4]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-[#131715]' : info.colorText}`}
                      aria-hidden="true"
                    />
                    <span>{info.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Input Type Segmented Selector */}
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#A8B0A6]">Input style</span>
                <div
                  role="radiogroup"
                  aria-label="Habit input type"
                  className="inline-flex items-center rounded-full bg-[#131715] p-0.5 border border-[#2D3831]"
                >
                  {INPUT_TYPES.map((t) => {
                    const active = newInputType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleSelectNewType(t.id)}
                        className={`min-h-[28px] rounded-full px-2.5 font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
                          active
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'text-[#A8B0A6] hover:text-[#EFECE4]'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {newInputType === 'number' && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    maxLength={12}
                    placeholder="Unit (hrs)"
                    aria-label="Number unit"
                    className="min-h-[40px] rounded-lg border border-[#313D36] bg-[#131715] px-2.5 text-base sm:text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0}
                    value={newTargetValue}
                    onChange={(e) => setNewTargetValue(e.target.value)}
                    placeholder="Target (opt)"
                    aria-label="Target value"
                    className="min-h-[40px] rounded-lg border border-[#313D36] bg-[#131715] px-2.5 font-mono text-base sm:text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
                  />
                  <select
                    value={newTargetDir}
                    onChange={(e) => setNewTargetDir(e.target.value as HabitTargetDirection)}
                    aria-label="Target direction"
                    className="min-h-[40px] rounded-lg border border-[#313D36] bg-[#131715] px-2 text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                  >
                    <option value="at_least">At least ≥</option>
                    <option value="at_most">At most ≤</option>
                  </select>
                </div>
              )}

              {newInputType === 'time' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    value={newTargetValue}
                    onChange={(e) => setNewTargetValue(e.target.value)}
                    aria-label="Target time"
                    className="min-h-[40px] rounded-lg border border-[#313D36] bg-[#131715] px-2.5 font-mono text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                  />
                  <select
                    value={newTargetDir}
                    onChange={(e) => setNewTargetDir(e.target.value as HabitTargetDirection)}
                    aria-label="Time target direction"
                    className="min-h-[40px] rounded-lg border border-[#313D36] bg-[#131715] px-2 text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                  >
                    <option value="at_most">By (earlier ≤)</option>
                    <option value="at_least">After (later ≥)</option>
                  </select>
                </div>
              )}
            </div>
          </form>

          <div className="space-y-2">
            <h3 className="text-xs font-medium text-[#A8B0A6]">Active Habits</h3>
            {activeHabits.length === 0 ? (
              <p className="rounded-xl border border-[#2C3630] bg-[#1B211E] px-4 py-4 text-xs text-[#A8B0A6]">
                No active habits. Add one above or restore an archived habit below.
              </p>
            ) : (
              <ul className="divide-y divide-[#29332D] rounded-xl border border-[#2C3630] bg-[#1B211E] overflow-hidden">
                {activeHabits.map((habit) => {
                  const isEditing = editingId === habit.id;
                  const meta = summarizeTrackerMeta(habit);
                  return (
                    <li key={habit.id} className="px-3.5 py-2.5">
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingLabel}
                              onChange={(e) => setEditingLabel(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void commitEdit(habit);
                                } else if (e.key === 'Escape') {
                                  setEditingId(null);
                                }
                              }}
                              aria-label={`Edit ${habit.label}`}
                              className="flex-1 min-h-[40px] rounded-lg border border-[#EFECE4] bg-[#131715] px-2.5 text-base sm:text-sm text-[#EFECE4] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => void commitEdit(habit)}
                              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[#EFECE4] text-[#131715] touch-manipulation"
                              aria-label={`Save changes for ${habit.label}`}
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#CBD3C9] hover:bg-[#252E29] touch-manipulation"
                              aria-label="Cancel edit"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {INPUT_TYPES.map((t) => {
                              const active = editingInputType === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => {
                                    setEditingInputType(t.id);
                                    setEditingTargetValue('');
                                    setEditingTargetDir(t.id === 'time' ? 'at_most' : 'at_least');
                                  }}
                                  className={`min-h-[28px] rounded-full px-2.5 font-mono text-[11px] font-semibold transition-colors touch-manipulation ${
                                    active
                                      ? 'bg-[#EFECE4] text-[#111412]'
                                      : 'bg-[#131715] text-[#A8B0A6] hover:text-[#EFECE4]'
                                  }`}
                                >
                                  {t.label}
                                </button>
                              );
                            })}
                          </div>

                          {editingInputType === 'number' && (
                            <div className="grid grid-cols-3 gap-1.5">
                              <input
                                type="text"
                                value={editingUnit}
                                onChange={(e) => setEditingUnit(e.target.value)}
                                maxLength={12}
                                placeholder="Unit"
                                className="min-h-[38px] rounded-lg border border-[#313D36] bg-[#131715] px-2 text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                              />
                              <input
                                type="number"
                                inputMode="decimal"
                                step="0.5"
                                min={0}
                                value={editingTargetValue}
                                onChange={(e) => setEditingTargetValue(e.target.value)}
                                placeholder="Target"
                                className="min-h-[38px] rounded-lg border border-[#313D36] bg-[#131715] px-2 font-mono text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                              />
                              <select
                                value={editingTargetDir}
                                onChange={(e) =>
                                  setEditingTargetDir(e.target.value as HabitTargetDirection)
                                }
                                className="min-h-[38px] rounded-lg border border-[#313D36] bg-[#131715] px-1.5 text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                              >
                                <option value="at_least">≥</option>
                                <option value="at_most">≤</option>
                              </select>
                            </div>
                          )}

                          {editingInputType === 'time' && (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="time"
                                value={editingTargetValue}
                                onChange={(e) => setEditingTargetValue(e.target.value)}
                                className="min-h-[38px] rounded-lg border border-[#313D36] bg-[#131715] px-2 font-mono text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                              />
                              <select
                                value={editingTargetDir}
                                onChange={(e) =>
                                  setEditingTargetDir(e.target.value as HabitTargetDirection)
                                }
                                className="min-h-[38px] rounded-lg border border-[#313D36] bg-[#131715] px-2 text-base sm:text-xs text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none"
                              >
                                <option value="at_most">By (earlier ≤)</option>
                                <option value="at_least">After (later ≥)</option>
                              </select>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <PillarBadge pillar={habit.pillar} compact />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-[#EFECE4] truncate">
                              {habit.label}
                            </p>
                            {meta && (
                              <p className="font-mono text-[10.5px] text-[#A8B0A6] truncate">
                                {meta}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditing(habit)}
                            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#A8B0A6] hover:bg-[#242E28] hover:text-[#EFECE4] transition-colors touch-manipulation"
                            aria-label={`Edit ${habit.label}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onToggleArchiveHabit(habit.id, false)}
                            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#A8B0A6] hover:bg-[#242E28] hover:text-[#EFECE4] transition-colors touch-manipulation"
                            aria-label={`Archive ${habit.label}`}
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {archivedHabits.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-medium text-[#8E988E]">Archived</h3>
              <ul className="divide-y divide-[#252E29] rounded-xl border border-[#2C3630] bg-[#161C19] overflow-hidden">
                {archivedHabits.map((habit) => (
                  <li key={habit.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <PillarBadge pillar={habit.pillar} compact />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[#A8B0A6] truncate">{habit.label}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onToggleArchiveHabit(habit.id, true)}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg border border-[#35433B] text-xs font-medium text-[#EFECE4] hover:bg-[#242E28] transition-colors whitespace-nowrap touch-manipulation"
                      aria-label={`Restore ${habit.label}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
