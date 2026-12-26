import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { MonthlyGoal, Pillar } from '../types/models';
import { PILLAR_INFO } from './PillarBadge';

interface GoalDrawerProps {
  isOpen: boolean;
  month: string;
  editingGoal: MonthlyGoal | null;
  onClose: () => void;
  onSave: (goal: MonthlyGoal) => Promise<void>;
}

const PILLARS: Pillar[] = ['physical', 'mental', 'spiritual'];

export const STARTER_SPARKS_BY_PILLAR: Record<Pillar, string[]> = {
  physical: [
    'Put on shoes and walk to the end of the block',
    'Do 5 slow squats or wall pushups',
    'Fill a tall glass of water and stretch for 2 minutes',
  ],
  mental: [
    'Open the file and write 2 messy lines',
    'Read just one page with phone in another room',
    'Write down the smallest next verb on paper',
  ],
  spiritual: [
    'Sit quietly by a window for 3 slow breaths',
    'Write one honest line of gratitude',
    'Step outside and notice 3 quiet details',
  ],
};

export function GoalDrawer({
  isOpen,
  month,
  editingGoal,
  onClose,
  onSave,
}: GoalDrawerProps) {
  const [title, setTitle] = useState('');
  const [pillar, setPillar] = useState<Pillar>('physical');
  const [targetReps, setTargetReps] = useState(12);
  const [sparks, setSparks] = useState<string[]>([]);
  const [sparkInput, setSparkInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingGoal) {
      setTitle(editingGoal.title);
      setPillar(editingGoal.pillar);
      setTargetReps(editingGoal.targetReps);
      setSparks(editingGoal.sparkActions);
    } else {
      setTitle('');
      setPillar('physical');
      setTargetReps(12);
      setSparks([]);
    }
    setSparkInput('');
    setError(null);
  }, [isOpen, editingGoal]);

  if (!isOpen) return null;

  const suggestions = STARTER_SPARKS_BY_PILLAR[pillar];

  const handleAddSpark = () => {
    const cleaned = sparkInput.trim();
    if (!cleaned) return;
    if (!sparks.includes(cleaned)) {
      setSparks((prev) => [...prev, cleaned]);
    }
    setSparkInput('');
  };

  const handleToggleSuggestion = (text: string) => {
    if (sparks.includes(text)) {
      setSparks((prev) => prev.filter((s) => s !== text));
    } else {
      setSparks((prev) => [...prev, text]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Give this monthly arc a short title.');
      return;
    }

    const pendingSpark = sparkInput.trim();
    const combinedSparks = pendingSpark
      ? Array.from(new Set([...sparks, pendingSpark]))
      : sparks;

    // Populate helpful pillar starter sparks if left blank
    const finalSparks =
      combinedSparks.length > 0 ? combinedSparks : suggestions.slice(0, 2);

    const goal: MonthlyGoal = editingGoal
      ? {
          ...editingGoal,
          title: trimmedTitle,
          pillar,
          targetReps,
          completedDates: editingGoal.completedDates ?? [],
          sparkActions: finalSparks,
        }
      : {
          id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          month,
          title: trimmedTitle,
          pillar,
          targetReps,
          currentReps: 0,
          completedDates: [],
          sparkActions: finalSparks,
          active: true,
          createdAt: Date.now(),
        };

    await onSave(goal);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editingGoal ? 'Edit Monthly Goal' : 'New Monthly Goal'}
    >
      <div className="w-full max-w-[480px] max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#323E37] bg-[#161C19] text-[#EFECE4] shadow-2xl">
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-[#4A5850]" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#29332D]">
          <h2 className="text-base font-semibold tracking-tight">
            {editingGoal ? 'Edit Monthly Arc' : 'New Monthly 1% Goal'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#CBD3C9] hover:bg-[#242E28] hover:text-[#EFECE4]"
            aria-label="Close goal editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Title */}
          <div className="space-y-1.5">
            <label htmlFor="goal-title-input" className="block text-xs font-semibold text-[#EFECE4]">
              Goal Title
            </label>
            <input
              id="goal-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              maxLength={64}
              placeholder="e.g., Write 12 focused sessions"
              className="w-full min-h-[44px] rounded-xl border border-[#35433B] bg-[#131715] px-3.5 text-sm text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
              autoFocus
            />
            {error && <p className="text-xs text-[#EFECE4]">{error}</p>}
          </div>

          {/* Pillar */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#EFECE4]">Pillar</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Goal pillar">
              {PILLARS.map((pillarId) => {
                const info = PILLAR_INFO[pillarId];
                const Icon = info.icon;
                const selected = pillar === pillarId;
                return (
                  <button
                    key={pillarId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPillar(pillarId)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715] font-semibold'
                        : 'border border-[#313D36] bg-[#131715] text-[#CBD3C9] font-medium hover:border-[#4D5E54]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-[#131715]' : info.colorText}`}
                      aria-hidden="true"
                    />
                    <span>
                      {info.letter} · {info.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Reps Stepper */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#2D3831] bg-[#1B211E] px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-[#EFECE4]">Target Monthly Reps</p>
              <p className="text-[11px] text-[#A8B0A6]">Steady cadence from 1 to 31</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTargetReps((r) => Math.max(1, r - 1))}
                disabled={targetReps <= 1}
                aria-label="Decrease target reps"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#35433B] bg-[#131715] text-[#EFECE4] disabled:opacity-40 hover:border-[#EFECE4]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span
                data-testid="goal-target-reps-value"
                className="w-8 text-center font-mono text-base font-semibold tabular-nums text-[#EFECE4]"
              >
                {targetReps}
              </span>
              <button
                type="button"
                onClick={() => setTargetReps((r) => Math.min(31, r + 1))}
                disabled={targetReps >= 31}
                aria-label="Increase target reps"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#35433B] bg-[#131715] text-[#EFECE4] disabled:opacity-40 hover:border-[#EFECE4]"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Spark Pool */}
          <div className="space-y-2.5">
            <div>
              <label htmlFor="goal-spark-input" className="block text-xs font-semibold text-[#EFECE4]">
                Spark Pool (2-minute entry actions)
              </label>
              <p className="text-[11px] text-[#A8B0A6] mt-0.5">
                Leave blank to auto-fill starter sparks for this pillar.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                id="goal-spark-input"
                type="text"
                value={sparkInput}
                onChange={(e) => setSparkInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSpark();
                  }
                }}
                maxLength={80}
                placeholder="e.g., Open the file and write 2 messy lines"
                className="flex-1 min-h-[44px] rounded-xl border border-[#35433B] bg-[#131715] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddSpark}
                className="min-h-[44px] px-3.5 rounded-xl border border-[#46564C] bg-[#1B211E] text-xs font-semibold text-[#EFECE4] hover:border-[#EFECE4] whitespace-nowrap"
              >
                Add Spark
              </button>
            </div>

            {sparks.length > 0 && (
              <ul className="space-y-1.5">
                {sparks.map((spark) => (
                  <li
                    key={spark}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#35433B] bg-[#1B211E] px-3 py-2 text-xs text-[#EFECE4]"
                  >
                    <span className="leading-snug">{spark}</span>
                    <button
                      type="button"
                      onClick={() => setSparks((prev) => prev.filter((s) => s !== spark))}
                      aria-label={`Remove spark: ${spark}`}
                      className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-[#A8B0A6] hover:bg-[#2A342E] hover:text-[#EFECE4]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Starter Suggestions */}
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-medium text-[#8E988E]">
                Starter ideas for {PILLAR_INFO[pillar].label}:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((text) => {
                  const included = sparks.includes(text);
                  return (
                    <button
                      key={text}
                      type="button"
                      onClick={() => handleToggleSuggestion(text)}
                      className={`text-left text-[11px] px-2.5 py-1.5 rounded-lg border transition-colors ${
                        included
                          ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715] font-semibold'
                          : 'border-[#313D36] bg-[#131715] text-[#B8C0B6] hover:border-[#56665C] hover:text-[#EFECE4]'
                      }`}
                    >
                      + {text}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-2 pb-1">
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#EFECE4] text-sm font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-[0.99] transition-all"
            >
              {editingGoal ? 'Save Changes' : 'Create Monthly Goal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
