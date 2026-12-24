import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import {
  getVisibleContextChips,
  normalizeContextChip,
  type CustomChipsPrefs,
} from '../db/profileStore';
import type { DailyLog, JournalEntry } from '../types/models';
import { hasJournalContent, isValidPillarScore } from '../engine/vitality';
import { compareDateKeys, formatTimelineDate } from '../utils/dates';
import { PillarScorePill } from './PillarBadge';

interface JournalTabProps {
  selectedDate: string;
  todayKey: string;
  currentLog: DailyLog;
  currentJournal: JournalEntry;
  allLogs: DailyLog[];
  allJournals: JournalEntry[];
  customChipsPrefs: CustomChipsPrefs;
  onUpdateCustomChipsPrefs: (prefs: CustomChipsPrefs) => void;
  onSaveJournal: (entry: JournalEntry) => Promise<void>;
  onToggleContextTag: (tag: string) => Promise<void>;
  onSelectDate: (dateKey: string) => void;
}

type EditorMode = 'pulse' | 'open';

export function JournalTab({
  selectedDate,
  todayKey,
  currentLog,
  currentJournal,
  allLogs,
  allJournals,
  customChipsPrefs,
  onUpdateCustomChipsPrefs,
  onSaveJournal,
  onToggleContextTag,
  onSelectDate,
}: JournalTabProps) {
  const [mode, setMode] = useState<EditorMode>('pulse');
  const [draft, setDraft] = useState<JournalEntry>(currentJournal);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [customTagInput, setCustomTagInput] = useState('');
  const [showCustomTagForm, setShowCustomTagForm] = useState(false);

  const timerRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<JournalEntry | null>(null);
  const onSaveRef = useRef(onSaveJournal);
  onSaveRef.current = onSaveJournal;

  // Sync draft when switching dates or when updated externally (e.g. Onboarding Day 1 Intention)
  useEffect(() => {
    if (timerRef.current !== null && pendingDraftRef.current) {
      if (pendingDraftRef.current.date !== selectedDate) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
        const toFlush = pendingDraftRef.current;
        pendingDraftRef.current = null;
        void onSaveRef.current(toFlush);
      } else {
        return;
      }
    }
    setDraft(currentJournal);
    setSaveState(hasJournalContent(currentJournal) ? 'saved' : 'idle');
  }, [selectedDate, currentJournal.date, currentJournal.updatedAt]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null && pendingDraftRef.current) {
        window.clearTimeout(timerRef.current);
        void onSaveRef.current(pendingDraftRef.current);
      }
    };
  }, []);

  const updateField = (field: 'win' | 'leak' | 'lever' | 'freeText', value: string) => {
    const nextDraft: JournalEntry = {
      ...draft,
      date: selectedDate,
      [field]: value,
    };
    setDraft(nextDraft);
    setSaveState('saving');
    pendingDraftRef.current = nextDraft;

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(async () => {
      timerRef.current = null;
      const toSave = pendingDraftRef.current;
      pendingDraftRef.current = null;
      if (toSave) {
        await onSaveRef.current(toSave);
        setSaveState('saved');
      }
    }, 400);
  };

  const allVisibleTags = useMemo(
    () => getVisibleContextChips(customChipsPrefs, currentLog.contextTags),
    [customChipsPrefs, currentLog.contextTags]
  );

  const activeTagsSet = useMemo(() => new Set(currentLog.contextTags), [currentLog.contextTags]);

  const handleAddCustomTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeContextChip(customTagInput);
    if (!cleaned) return;
    if (!customChipsPrefs.customChips.includes(cleaned)) {
      onUpdateCustomChipsPrefs({
        ...customChipsPrefs,
        customChips: [...customChipsPrefs.customChips, cleaned],
      });
    }
    if (!activeTagsSet.has(cleaned)) {
      await onToggleContextTag(cleaned);
    }
    setCustomTagInput('');
    setShowCustomTagForm(false);
  };

  const timelineItems = useMemo(() => {
    const logMap = new Map<string, DailyLog>(allLogs.map((l) => [l.date, l]));
    const journalMap = new Map<string, JournalEntry>(allJournals.map((j) => [j.date, j]));
    const dateSet = new Set<string>();

    for (const j of allJournals) {
      if (hasJournalContent(j)) dateSet.add(j.date);
    }
    for (const l of allLogs) {
      if (
        l.contextTags.length > 0 ||
        isValidPillarScore(l.physical) ||
        isValidPillarScore(l.mental) ||
        isValidPillarScore(l.spiritual)
      ) {
        dateSet.add(l.date);
      }
    }

    return Array.from(dateSet)
      .sort((a, b) => compareDateKeys(b, a))
      .slice(0, 20)
      .map((date) => {
        const log = logMap.get(date);
        const journal = journalMap.get(date);
        const snippet =
          journal?.win.trim() ||
          journal?.freeText.trim() ||
          journal?.lever.trim() ||
          journal?.leak.trim() ||
          '';
        return {
          date,
          log,
          journal,
          snippet,
        };
      });
  }, [allLogs, allJournals]);

  return (
    <div className="space-y-4">
      {/* Editor Card */}
      <section
        aria-label="Daily journal editor"
        data-tour="journal-editor"
        className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Journal editor mode"
            className="inline-flex items-center gap-1 rounded-xl bg-[#131715] p-1 border border-[#2E3A33]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'pulse'}
              onClick={() => setMode('pulse')}
              className={`min-h-[36px] px-3 rounded-lg text-xs transition-colors whitespace-nowrap ${
                mode === 'pulse'
                  ? 'bg-[#EFECE4] text-[#131715] font-semibold'
                  : 'text-[#A8B0A6] hover:text-[#EFECE4] font-medium'
              }`}
            >
              Quick Pulse
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'open'}
              onClick={() => setMode('open')}
              className={`min-h-[36px] px-3 rounded-lg text-xs transition-colors whitespace-nowrap ${
                mode === 'open'
                  ? 'bg-[#EFECE4] text-[#131715] font-semibold'
                  : 'text-[#A8B0A6] hover:text-[#EFECE4] font-medium'
              }`}
            >
              Open Journal
            </button>
          </div>

          <span
            data-testid="journal-save-status"
            aria-live="polite"
            className="inline-flex items-center gap-1 text-[11px] text-[#A8B0A6] whitespace-nowrap"
          >
            {saveState === 'saving' && 'Saving...'}
            {saveState === 'saved' && (
              <>
                <Check className="w-3 h-3 text-[#EFECE4]" aria-hidden="true" />
                <span>Saved locally</span>
              </>
            )}
            {saveState === 'idle' && 'Local only'}
          </span>
        </div>

        {mode === 'pulse' ? (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="journal-win"
                className="block text-xs font-semibold text-[#EFECE4] mb-1.5"
              >
                One Win
              </label>
              <input
                id="journal-win"
                type="text"
                value={draft.win}
                onChange={(e) => updateField('win', e.target.value)}
                placeholder="Something worth keeping from today..."
                className="w-full min-h-[44px] rounded-xl border border-[#313D36] bg-[#131715] px-3.5 text-sm text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="journal-leak"
                className="block text-xs font-semibold text-[#EFECE4] mb-1.5"
              >
                Leak
              </label>
              <input
                id="journal-leak"
                type="text"
                value={draft.leak}
                onChange={(e) => updateField('leak', e.target.value)}
                placeholder="Where did energy or attention slip?"
                className="w-full min-h-[44px] rounded-xl border border-[#313D36] bg-[#131715] px-3.5 text-sm text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="journal-lever"
                className="block text-xs font-semibold text-[#EFECE4] mb-1.5"
              >
                Lever
              </label>
              <input
                id="journal-lever"
                type="text"
                value={draft.lever}
                onChange={(e) => updateField('lever', e.target.value)}
                placeholder="One small adjustment for tomorrow..."
                className="w-full min-h-[44px] rounded-xl border border-[#313D36] bg-[#131715] px-3.5 text-sm text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none transition-colors"
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="journal-open-text" className="sr-only">
              Open journal entry
            </label>
            <textarea
              id="journal-open-text"
              rows={7}
              value={draft.freeText}
              onChange={(e) => updateField('freeText', e.target.value)}
              placeholder="Write freely — thoughts, textures of the day, quiet observations..."
              className="w-full rounded-xl border border-[#313D36] bg-[#131715] p-3.5 text-sm leading-relaxed text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none resize-y transition-colors"
            />
          </div>
        )}
      </section>

      {/* 1-Tap Context Chips Card */}
      <section
        aria-label="Context tags"
        className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#EFECE4] tracking-tight">
            Context Chips
          </h2>
          <button
            type="button"
            onClick={() => setShowCustomTagForm((prev) => !prev)}
            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#313D36] text-xs font-medium text-[#CBD3C9] hover:bg-[#242E28] hover:text-[#EFECE4] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Custom chip</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {allVisibleTags.map((tag) => {
            const active = activeTagsSet.has(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => void onToggleContextTag(tag)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs transition-all duration-150 active:scale-95 whitespace-nowrap ${
                  active
                    ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715] font-semibold'
                    : 'border border-[#313D36] bg-[#141916] text-[#B8C0B6] font-medium hover:border-[#4D5E54] hover:text-[#EFECE4]'
                }`}
              >
                {active && <Check className="w-3 h-3 shrink-0" strokeWidth={3} aria-hidden="true" />}
                <span>{tag}</span>
              </button>
            );
          })}
        </div>

        {showCustomTagForm && (
          <form onSubmit={handleAddCustomTag} className="flex gap-2 pt-1">
            <input
              type="text"
              value={customTagInput}
              onChange={(e) => setCustomTagInput(e.target.value)}
              placeholder="e.g., morning-walk"
              aria-label="Custom context tag"
              maxLength={24}
              className="flex-1 min-h-[42px] rounded-xl border border-[#35433B] bg-[#131715] px-3 text-xs text-[#EFECE4] placeholder:text-[#737E75] focus:border-[#EFECE4] focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="min-h-[42px] px-3.5 rounded-xl bg-[#EFECE4] text-xs font-semibold text-[#131715] hover:bg-[#FAF7F0] transition-colors whitespace-nowrap"
            >
              Add
            </button>
          </form>
        )}
      </section>

      {/* Recent Entries Timeline */}
      <section aria-label="Recent entries timeline" className="space-y-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-semibold text-[#EFECE4] tracking-tight">
            Recent Entries
          </h2>
          <span className="font-mono text-xs tabular-nums text-[#8E988E]">
            {timelineItems.length} {timelineItems.length === 1 ? 'day' : 'days'}
          </span>
        </div>

        {timelineItems.length === 0 ? (
          <div className="rounded-2xl border border-[#2C3630] bg-[#1B211E] px-4 py-6 text-center">
            <p className="text-sm text-[#CBD3C9]">Your timeline begins here.</p>
            <p className="mt-1 text-xs text-[#8E988E]">
              Log a pillar score, tap a context chip, or jot down one win above.
            </p>
          </div>
        ) : (
          <ul className="space-y-2" data-testid="journal-timeline">
            {timelineItems.map(({ date, log, snippet }) => {
              const isSelected = date === selectedDate;
              const phys = log && isValidPillarScore(log.physical) ? log.physical : null;
              const ment = log && isValidPillarScore(log.mental) ? log.mental : null;
              const spir = log && isValidPillarScore(log.spiritual) ? log.spiritual : null;
              const tags = log?.contextTags ?? [];

              return (
                <li key={date}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDate(date);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`w-full text-left rounded-2xl p-3.5 transition-colors ${
                      isSelected
                        ? 'border-2 border-[#EFECE4] bg-[#212924]'
                        : 'border border-[#2C3630] bg-[#1B211E] hover:border-[#46564C]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EFECE4]">
                        {formatTimelineDate(date, todayKey)}
                      </span>

                      {/* Labeled high-contrast monochrome-safe mini badges (P 4, M 3, S 5) */}
                      <div
                        className="flex items-center gap-1.5"
                        aria-label={`Vitality: Physical ${phys ?? 'unlogged'}, Mental ${ment ?? 'unlogged'}, Spiritual ${spir ?? 'unlogged'}`}
                      >
                        <PillarScorePill pillar="physical" score={phys} />
                        <PillarScorePill pillar="mental" score={ment} />
                        <PillarScorePill pillar="spiritual" score={spir} />
                      </div>
                    </div>

                    {snippet ? (
                      <p className="mt-2 text-xs leading-relaxed text-[#D5DBD2] line-clamp-2">
                        {snippet}
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-[#8E988E]">
                        Check-in logged · No written note yet
                      </p>
                    )}

                    {tags.length > 0 && (
                      <p className="mt-2 text-[11px] text-[#A8B0A6] truncate">
                        {tags.join(' · ')}
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
