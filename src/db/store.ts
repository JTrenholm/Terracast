import type {
  DailyLog,
  Experiment,
  Habit,
  JournalEntry,
  MonthlyGoal,
  Pillar,
} from '../types/models';
export {
  applySlotScoreToDailyLog,
  applyTrackerValueToDailyLog,
  deriveDailyPillarScores,
  doesTrackerMeetTarget,
  formatMinutesToHHMM,
  formatMinutesToTime12,
  parseTimeToMinutes,
} from '../engine/vitality';

const DB_NAME = 'terracast_db';
const DB_VERSION = 1;

export const STORE_NAMES = {
  dailyLogs: 'dailyLogs',
  habits: 'habits',
  journalEntries: 'journalEntries',
  monthlyGoals: 'monthlyGoals',
  experiments: 'experiments',
} as const;

export type StoreName = (typeof STORE_NAMES)[keyof typeof STORE_NAMES];

export const STARTER_HABITS: readonly { id: string; label: string; pillar: Pillar }[] = [
  { id: 'habit-phys-sleep', label: 'Sleep Window', pillar: 'physical' },
  { id: 'habit-phys-move', label: 'Move / Train', pillar: 'physical' },
  { id: 'habit-ment-focus', label: 'Deep Focus Block', pillar: 'mental' },
  { id: 'habit-ment-drift', label: 'Low Mindless Drift', pillar: 'mental' },
  { id: 'habit-spir-stillness', label: 'Stillness / Grounding', pillar: 'spiritual' },
  { id: 'habit-spir-gratitude', label: 'Gratitude / Values Check', pillar: 'spiritual' },
];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAMES.dailyLogs)) {
        db.createObjectStore(STORE_NAMES.dailyLogs, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORE_NAMES.habits)) {
        db.createObjectStore(STORE_NAMES.habits, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_NAMES.journalEntries)) {
        db.createObjectStore(STORE_NAMES.journalEntries, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORE_NAMES.monthlyGoals)) {
        db.createObjectStore(STORE_NAMES.monthlyGoals, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_NAMES.experiments)) {
        db.createObjectStore(STORE_NAMES.experiments, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open Terracast IndexedDB.'));
    };
  });

  return dbPromise;
}

async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll() as IDBRequest<T[]>;
    let result: T[] = [];
    req.onsuccess = () => {
      result = req.result;
    };
    req.onerror = () => reject(req.error ?? new Error(`Failed to read ${storeName}.`));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error(`Transaction error on ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted on ${storeName}.`));
  });
}

async function getByKey<T>(storeName: StoreName, key: string): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key) as IDBRequest<T | undefined>;
    let result: T | undefined;
    req.onsuccess = () => {
      result = req.result;
    };
    req.onerror = () => reject(req.error ?? new Error(`Failed to get key from ${storeName}.`));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error(`Transaction error on ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted on ${storeName}.`));
  });
}

async function putInStore<T>(storeName: StoreName, value: T): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(value);
    req.onerror = () => reject(req.error ?? new Error(`Failed to write ${storeName}.`));
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error ?? new Error(`Transaction error on ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted on ${storeName}.`));
  });
}

async function deleteFromStore(storeName: StoreName, key: string): Promise<void> {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onerror = () => reject(req.error ?? new Error(`Failed to delete from ${storeName}.`));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Transaction error on ${storeName}.`));
    tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted on ${storeName}.`));
  });
}

/**
 * Creates a clean empty DailyLog record for a given local date key.
 */
export function createEmptyDailyLog(date: string): DailyLog {
  return {
    date,
    physical: null,
    mental: null,
    spiritual: null,
    completedHabitIds: [],
    contextTags: [],
    unstickWins: 0,
    updatedAt: Date.now(),
  };
}

/**
 * Creates a clean empty JournalEntry record for a given local date key.
 */
export function createEmptyJournalEntry(date: string): JournalEntry {
  return {
    date,
    win: '',
    leak: '',
    lever: '',
    freeText: '',
    updatedAt: Date.now(),
  };
}

/**
 * Seeds the 6 default starter habits ONLY if the `habits` store is completely empty.
 */
export async function ensureStarterHabits(): Promise<Habit[]> {
  const existing = await getAllFromStore<Habit>(STORE_NAMES.habits);
  if (existing.length > 0) {
    return existing.sort((a, b) => a.createdAt - b.createdAt);
  }

  const baseTime = Date.now();
  const seeded: Habit[] = STARTER_HABITS.map((item, idx) => ({
    id: item.id,
    label: item.label,
    pillar: item.pillar,
    active: true,
    createdAt: baseTime + idx,
  }));

  const db = await openDatabase();
  return new Promise<Habit[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAMES.habits, 'readwrite');
    const store = tx.objectStore(STORE_NAMES.habits);
    for (const habit of seeded) {
      store.put(habit);
    }
    tx.oncomplete = () => resolve(seeded);
    tx.onerror = () => reject(tx.error ?? new Error('Failed to seed starter habits.'));
    tx.onabort = () => reject(tx.error ?? new Error('Starter habit seed aborted.'));
  });
}

// Daily Logs
export const getAllDailyLogs = (): Promise<DailyLog[]> =>
  getAllFromStore<DailyLog>(STORE_NAMES.dailyLogs);

export const getDailyLog = (date: string): Promise<DailyLog | undefined> =>
  getByKey<DailyLog>(STORE_NAMES.dailyLogs, date);

export const saveDailyLog = (log: DailyLog): Promise<DailyLog> =>
  putInStore<DailyLog>(STORE_NAMES.dailyLogs, { ...log, updatedAt: Date.now() });

// Habits
export const getAllHabits = async (): Promise<Habit[]> => {
  const items = await getAllFromStore<Habit>(STORE_NAMES.habits);
  return items.sort((a, b) => a.createdAt - b.createdAt);
};

export const saveHabit = (habit: Habit): Promise<Habit> =>
  putInStore<Habit>(STORE_NAMES.habits, habit);

export const deleteHabit = (id: string): Promise<void> =>
  deleteFromStore(STORE_NAMES.habits, id);

// Journal Entries
export const getAllJournalEntries = (): Promise<JournalEntry[]> =>
  getAllFromStore<JournalEntry>(STORE_NAMES.journalEntries);

export const getJournalEntry = (date: string): Promise<JournalEntry | undefined> =>
  getByKey<JournalEntry>(STORE_NAMES.journalEntries, date);

export const saveJournalEntry = (entry: JournalEntry): Promise<JournalEntry> =>
  putInStore<JournalEntry>(STORE_NAMES.journalEntries, { ...entry, updatedAt: Date.now() });

// Monthly Goals (Pass 2 & Calendar Upgrade)
export const toggleGoalDate = (goal: MonthlyGoal, dateKey: string): MonthlyGoal => {
  const existing = Array.isArray(goal.completedDates) ? goal.completedDates : [];
  const nextSet = new Set<string>(existing);
  if (nextSet.has(dateKey)) {
    nextSet.delete(dateKey);
  } else {
    nextSet.add(dateKey);
  }
  const nextCompletedDates = Array.from(nextSet).sort();
  return {
    ...goal,
    completedDates: nextCompletedDates,
    currentReps: nextCompletedDates.length,
  };
};

export const markGoalDateCompleted = (goal: MonthlyGoal, dateKey: string): MonthlyGoal => {
  const existing = Array.isArray(goal.completedDates) ? goal.completedDates : [];
  const nextSet = new Set<string>(existing);
  nextSet.add(dateKey);
  const nextCompletedDates = Array.from(nextSet).sort();
  return {
    ...goal,
    completedDates: nextCompletedDates,
    currentReps: nextCompletedDates.length,
  };
};

export const getAllMonthlyGoals = async (): Promise<MonthlyGoal[]> => {
  const items = await getAllFromStore<MonthlyGoal>(STORE_NAMES.monthlyGoals);
  return items.sort((a, b) => a.createdAt - b.createdAt);
};

export const saveMonthlyGoal = (goal: MonthlyGoal): Promise<MonthlyGoal> =>
  putInStore<MonthlyGoal>(STORE_NAMES.monthlyGoals, goal);

export const deleteMonthlyGoal = (id: string): Promise<void> =>
  deleteFromStore(STORE_NAMES.monthlyGoals, id);

// Experiments (Pass 3 & 4 ready)
export const getAllExperiments = (): Promise<Experiment[]> =>
  getAllFromStore<Experiment>(STORE_NAMES.experiments);

export const saveExperiment = (experiment: Experiment): Promise<Experiment> =>
  putInStore<Experiment>(STORE_NAMES.experiments, experiment);

export interface FullStoreSnapshot {
  dailyLogs: DailyLog[];
  habits: Habit[];
  journalEntries: JournalEntry[];
  monthlyGoals: MonthlyGoal[];
  experiments: Experiment[];
}

/**
 * Surgically inserts demo records ONLY where no real (!isDemo) user record exists.
 * Returns counts of records actually written.
 */
export async function insertDemoDatasetSurgical(payload: {
  dailyLogs: DailyLog[];
  journalEntries: JournalEntry[];
  monthlyGoals: MonthlyGoal[];
  experiments?: Experiment[];
}): Promise<{
  logsAdded: number;
  journalsAdded: number;
  goalsAdded: number;
  experimentsAdded: number;
}> {
  const [existingLogs, existingJournals, existingGoals, existingExperiments] = await Promise.all([
    getAllDailyLogs(),
    getAllJournalEntries(),
    getAllMonthlyGoals(),
    getAllExperiments(),
  ]);

  const realLogDates = new Set(existingLogs.filter((l) => !l.isDemo).map((l) => l.date));
  const realJournalDates = new Set(existingJournals.filter((j) => !j.isDemo).map((j) => j.date));
  const realGoalIds = new Set(existingGoals.filter((g) => !g.isDemo).map((g) => g.id));
  const realExpIds = new Set(existingExperiments.filter((e) => !e.isDemo).map((e) => e.id));

  const logsToWrite = payload.dailyLogs.filter((l) => !realLogDates.has(l.date));
  const journalsToWrite = payload.journalEntries.filter((j) => !realJournalDates.has(j.date));
  const goalsToWrite = payload.monthlyGoals.filter((g) => !realGoalIds.has(g.id));
  const expsToWrite = (payload.experiments ?? []).filter((e) => !realExpIds.has(e.id));

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORE_NAMES.dailyLogs,
        STORE_NAMES.journalEntries,
        STORE_NAMES.monthlyGoals,
        STORE_NAMES.experiments,
      ],
      'readwrite'
    );

    const logStore = tx.objectStore(STORE_NAMES.dailyLogs);
    for (const log of logsToWrite) {
      logStore.put({ ...log, isDemo: true });
    }

    const journalStore = tx.objectStore(STORE_NAMES.journalEntries);
    for (const entry of journalsToWrite) {
      journalStore.put({ ...entry, isDemo: true });
    }

    const goalStore = tx.objectStore(STORE_NAMES.monthlyGoals);
    for (const goal of goalsToWrite) {
      goalStore.put({ ...goal, isDemo: true });
    }

    const expStore = tx.objectStore(STORE_NAMES.experiments);
    for (const exp of expsToWrite) {
      expStore.put({ ...exp, isDemo: true });
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to write demo dataset.'));
    tx.onabort = () => reject(tx.error ?? new Error('Demo dataset transaction aborted.'));
  });

  return {
    logsAdded: logsToWrite.length,
    journalsAdded: journalsToWrite.length,
    goalsAdded: goalsToWrite.length,
    experimentsAdded: expsToWrite.length,
  };
}

/**
 * Surgically deletes ONLY records flagged with `isDemo === true`, leaving 100% of real user data intact.
 */
export async function clearDemoRecords(): Promise<{
  logsRemoved: number;
  journalsRemoved: number;
  goalsRemoved: number;
  experimentsRemoved: number;
}> {
  const [logs, journals, goals, experiments] = await Promise.all([
    getAllDailyLogs(),
    getAllJournalEntries(),
    getAllMonthlyGoals(),
    getAllExperiments(),
  ]);

  const demoLogDates = logs.filter((l) => l.isDemo === true).map((l) => l.date);
  const demoJournalDates = journals.filter((j) => j.isDemo === true).map((j) => j.date);
  const demoGoalIds = goals.filter((g) => g.isDemo === true).map((g) => g.id);
  const demoExpIds = experiments.filter((e) => e.isDemo === true).map((e) => e.id);

  if (
    demoLogDates.length === 0 &&
    demoJournalDates.length === 0 &&
    demoGoalIds.length === 0 &&
    demoExpIds.length === 0
  ) {
    return { logsRemoved: 0, journalsRemoved: 0, goalsRemoved: 0, experimentsRemoved: 0 };
  }

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORE_NAMES.dailyLogs,
        STORE_NAMES.journalEntries,
        STORE_NAMES.monthlyGoals,
        STORE_NAMES.experiments,
      ],
      'readwrite'
    );

    const logStore = tx.objectStore(STORE_NAMES.dailyLogs);
    for (const date of demoLogDates) {
      logStore.delete(date);
    }

    const journalStore = tx.objectStore(STORE_NAMES.journalEntries);
    for (const date of demoJournalDates) {
      journalStore.delete(date);
    }

    const goalStore = tx.objectStore(STORE_NAMES.monthlyGoals);
    for (const id of demoGoalIds) {
      goalStore.delete(id);
    }

    const expStore = tx.objectStore(STORE_NAMES.experiments);
    for (const id of demoExpIds) {
      expStore.delete(id);
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear demo records.'));
    tx.onabort = () => reject(tx.error ?? new Error('Clear demo transaction aborted.'));
  });

  return {
    logsRemoved: demoLogDates.length,
    journalsRemoved: demoJournalDates.length,
    goalsRemoved: demoGoalIds.length,
    experimentsRemoved: demoExpIds.length,
  };
}

/**
 * Reads all 5 IndexedDB stores for complete local JSON backup.
 */
export async function exportAllStores(): Promise<FullStoreSnapshot> {
  const [dailyLogs, habits, journalEntries, monthlyGoals, experiments] = await Promise.all([
    getAllDailyLogs(),
    getAllHabits(),
    getAllJournalEntries(),
    getAllMonthlyGoals(),
    getAllExperiments(),
  ]);
  return { dailyLogs, habits, journalEntries, monthlyGoals, experiments };
}

/**
 * Imports validated records into all 5 IndexedDB stores (merge/upsert without wiping unrelated keys).
 */
export async function importAllStores(snapshot: FullStoreSnapshot): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORE_NAMES.dailyLogs,
        STORE_NAMES.habits,
        STORE_NAMES.journalEntries,
        STORE_NAMES.monthlyGoals,
        STORE_NAMES.experiments,
      ],
      'readwrite'
    );

    const logStore = tx.objectStore(STORE_NAMES.dailyLogs);
    for (const item of snapshot.dailyLogs) logStore.put(item);

    const habitStore = tx.objectStore(STORE_NAMES.habits);
    for (const item of snapshot.habits) habitStore.put(item);

    const journalStore = tx.objectStore(STORE_NAMES.journalEntries);
    for (const item of snapshot.journalEntries) journalStore.put(item);

    const goalStore = tx.objectStore(STORE_NAMES.monthlyGoals);
    for (const item of snapshot.monthlyGoals) goalStore.put(item);

    const expStore = tx.objectStore(STORE_NAMES.experiments);
    for (const item of snapshot.experiments) expStore.put(item);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to import backup into IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Import transaction aborted.'));
  });
}
