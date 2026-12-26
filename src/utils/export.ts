import type { FullStoreSnapshot } from '../db/store';
import type { DailyLog, Habit, JournalEntry } from '../types/models';
import { compareDateKeys } from './dates';
import { countJournalWords } from '../engine/textMiner';
import { hasJournalContent, isValidPillarScore } from '../engine/vitality';

export interface TerracastJsonBackup {
  app: 'Terracast';
  schemaVersion: 1;
  exportedAt: string;
  stores: FullStoreSnapshot;
}

/**
 * RFC-4180 compliant CSV field escaping.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converts a habit label into a tidy, R/Quarto/Excel-friendly snake_case column slug.
 */
export function slugifyHabitColumn(label: string, fallbackId: string): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const clean = base || fallbackId.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return `habit_${clean}`;
}

/**
 * Builds an RFC-4180 compliant Tidy CSV (1 row per date, chronologically sorted),
 * ready for direct import into R, Quarto, Python/pandas, or Excel.
 * Never emits NaN or Infinity.
 */
export function buildTidyCsv(
  allLogs: readonly DailyLog[],
  habits: readonly Habit[],
  allJournals: readonly JournalEntry[]
): string {
  const journalsByDate = new Map<string, JournalEntry>(allJournals.map((j) => [j.date, j]));
  const logsByDate = new Map<string, DailyLog>(allLogs.map((l) => [l.date, l]));

  // Union of all dates that have either a log or a journal entry, sorted oldest -> newest
  const allDates = Array.from(
    new Set<string>([...logsByDate.keys(), ...journalsByDate.keys()])
  ).sort(compareDateKeys);

  // Deduplicate habit column names deterministically
  const usedCols = new Set<string>();
  const habitCols = habits.map((habit) => {
    let col = slugifyHabitColumn(habit.label, habit.id);
    if (usedCols.has(col)) {
      let suffix = 2;
      while (usedCols.has(`${col}_${suffix}`)) suffix += 1;
      col = `${col}_${suffix}`;
    }
    usedCols.add(col);
    return { habit, col };
  });

  const headers = [
    'date',
    'physical',
    'mental',
    'spiritual',
    'overall',
    'unstick_wins',
    ...habitCols.map((h) => h.col),
    'context_tags',
    'journal_word_count',
    'has_journal',
    'am_physical',
    'am_mental',
    'am_spiritual',
    'pm_physical',
    'pm_mental',
    'pm_spiritual',
    'shift_physical',
    'shift_mental',
    'shift_spiritual',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const date of allDates) {
    const log = logsByDate.get(date);
    const journal = journalsByDate.get(date);

    const phys = log && isValidPillarScore(log.physical) ? log.physical : null;
    const ment = log && isValidPillarScore(log.mental) ? log.mental : null;
    const spir = log && isValidPillarScore(log.spiritual) ? log.spiritual : null;

    const validScores = [phys, ment, spir].filter((s): s is number => s !== null);
    const overall =
      validScores.length > 0
        ? (validScores.reduce((acc, v) => acc + v, 0) / validScores.length).toFixed(2)
        : '';

    const amPhys = log && isValidPillarScore(log.am?.physical) ? log.am!.physical! : null;
    const amMent = log && isValidPillarScore(log.am?.mental) ? log.am!.mental! : null;
    const amSpir = log && isValidPillarScore(log.am?.spiritual) ? log.am!.spiritual! : null;

    const pmPhys = log && isValidPillarScore(log.pm?.physical) ? log.pm!.physical! : null;
    const pmMent = log && isValidPillarScore(log.pm?.mental) ? log.pm!.mental! : null;
    const pmSpir = log && isValidPillarScore(log.pm?.spiritual) ? log.pm!.spiritual! : null;

    const shiftPhys = amPhys !== null && pmPhys !== null ? Number((pmPhys - amPhys).toFixed(2)) : '';
    const shiftMent = amMent !== null && pmMent !== null ? Number((pmMent - amMent).toFixed(2)) : '';
    const shiftSpir = amSpir !== null && pmSpir !== null ? Number((pmSpir - amSpir).toFixed(2)) : '';

    const unstickWins =
      log && Number.isFinite(log.unstickWins) ? Math.max(0, Math.floor(log.unstickWins)) : 0;

    const completedSet = new Set(log?.completedHabitIds ?? []);
    const habitValues = habitCols.map(({ habit }) => {
      const inputType = habit.inputType ?? 'check';
      if (inputType === 'number' || inputType === 'time') {
        const raw = log?.trackerValues?.[habit.id];
        if (raw === undefined || raw === null || raw === '') return '';
        if (typeof raw === 'number') return Number.isFinite(raw) ? raw : '';
        return raw;
      }
      return completedSet.has(habit.id) ? 1 : 0;
    });

    const contextTags = (log?.contextTags ?? []).join('; ');
    const wordCount = countJournalWords(journal);
    const hasJournal = journal ? (hasJournalContent(journal) ? 1 : 0) : 0;

    const rowCells = [
      date,
      phys ?? '',
      ment ?? '',
      spir ?? '',
      overall,
      unstickWins,
      ...habitValues,
      contextTags,
      wordCount,
      hasJournal,
      amPhys ?? '',
      amMent ?? '',
      amSpir ?? '',
      pmPhys ?? '',
      pmMent ?? '',
      pmSpir ?? '',
      shiftPhys,
      shiftMent,
      shiftSpir,
    ];

    rows.push(rowCells.map(escapeCsvCell).join(','));
  }

  return rows.join('\r\n');
}

/**
 * Serializes all 5 IndexedDB stores with schema version metadata.
 */
export function buildJsonBackup(snapshot: FullStoreSnapshot): string {
  const payload: TerracastJsonBackup = {
    app: 'Terracast',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    stores: snapshot,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses and validates an imported JSON backup file safely before touching IndexedDB.
 */
export function parseAndValidateJsonBackup(rawText: string):
  | {
      ok: true;
      snapshot: FullStoreSnapshot;
      summary: {
        dailyLogs: number;
        habits: number;
        journalEntries: number;
        monthlyGoals: number;
        experiments: number;
      };
    }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  const root = parsed as Record<string, unknown>;
  const storesRaw =
    root.stores && typeof root.stores === 'object'
      ? (root.stores as Record<string, unknown>)
      : root;

  const dailyLogs = Array.isArray(storesRaw.dailyLogs) ? storesRaw.dailyLogs : null;
  const habits = Array.isArray(storesRaw.habits) ? storesRaw.habits : null;
  const journalEntries = Array.isArray(storesRaw.journalEntries)
    ? storesRaw.journalEntries
    : null;
  const monthlyGoals = Array.isArray(storesRaw.monthlyGoals) ? storesRaw.monthlyGoals : [];
  const experiments = Array.isArray(storesRaw.experiments) ? storesRaw.experiments : [];

  if (!dailyLogs || !habits || !journalEntries) {
    return {
      ok: false,
      error: 'Backup is missing required Terracast stores (dailyLogs, habits, journalEntries).',
    };
  }

  const dateRe = /^\d{4}-\d{2}-\d{2}$/;

  for (const item of dailyLogs) {
    if (!item || typeof item !== 'object' || typeof (item as DailyLog).date !== 'string' || !dateRe.test((item as DailyLog).date)) {
      return { ok: false, error: 'One or more dailyLogs entries have an invalid YYYY-MM-DD date.' };
    }
  }

  for (const item of habits) {
    if (!item || typeof item !== 'object' || typeof (item as Habit).id !== 'string' || typeof (item as Habit).label !== 'string') {
      return { ok: false, error: 'One or more habits entries are missing required id or label fields.' };
    }
  }

  for (const item of journalEntries) {
    if (!item || typeof item !== 'object' || typeof (item as JournalEntry).date !== 'string' || !dateRe.test((item as JournalEntry).date)) {
      return { ok: false, error: 'One or more journalEntries have an invalid YYYY-MM-DD date.' };
    }
  }

  const snapshot: FullStoreSnapshot = {
    dailyLogs: dailyLogs as DailyLog[],
    habits: habits as Habit[],
    journalEntries: journalEntries as JournalEntry[],
    monthlyGoals: monthlyGoals as FullStoreSnapshot['monthlyGoals'],
    experiments: experiments as FullStoreSnapshot['experiments'],
  };

  return {
    ok: true,
    snapshot,
    summary: {
      dailyLogs: snapshot.dailyLogs.length,
      habits: snapshot.habits.length,
      journalEntries: snapshot.journalEntries.length,
      monthlyGoals: snapshot.monthlyGoals.length,
      experiments: snapshot.experiments.length,
    },
  };
}

/**
 * Triggers a clean client-side file download via Blob URL (100% offline).
 */
export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
