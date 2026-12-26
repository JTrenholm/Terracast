import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  computeHabitROI,
  computeNextDayLagSignals,
  computeWeeklyBrief,
  computeWithinDayShiftInsights,
  type LagFinding,
  type SignalTier,
  type TargetMetric,
} from '../engine/analytics';
import {
  buildActionPlaybook,
  type PlaybookAction,
  type TrialPrefillConfig,
} from '../engine/insights';
import { mineJournalAndContextSignals, type TextSignal } from '../engine/textMiner';
import { hasAnyPillarLogged, hasJournalContent } from '../engine/vitality';
import type {
  CityGrowth,
  DailyLog,
  Experiment,
  Habit,
  JournalEntry,
  MonthlyGoal,
  Pillar,
  RollingVitality,
} from '../types/models';
import { formatTimelineDate } from '../utils/dates';
import {
  buildJsonBackup,
  buildTidyCsv,
  parseAndValidateJsonBackup,
  triggerFileDownload,
} from '../utils/export';
import { exportAllStores, type FullStoreSnapshot } from '../db/store';
import { PILLAR_INFO } from './PillarBadge';
import { ExperimentRunner } from './lab/ExperimentRunner';
import {
  ActionPlaybookSection,
  HabitDumbbellPlot,
  VitalityConsistencyGrid,
} from './lab/LabVisuals';
import { RetroSlicer } from './lab/RetroSlicer';
import { VisualExplorer } from './lab/VisualExplorer';

const LAB_ACTIVE_STORAGE_KEY = 'terracast_lab_active';
type LabWorkspaceTab = 'brief' | 'explorer' | 'slice' | 'trials';

const WORKBENCH_TABS: ReadonlyArray<{ id: LabWorkspaceTab; label: string }> = [
  { id: 'brief', label: 'Brief' },
  { id: 'explorer', label: 'Explorer' },
  { id: 'slice', label: 'Slice' },
  { id: 'trials', label: 'Trials' },
];

interface LabTabProps {
  todayKey: string;
  devMode: boolean;
  allLogs: DailyLog[];
  allJournals: JournalEntry[];
  habits: Habit[];
  monthlyGoals: MonthlyGoal[];
  experiments: Experiment[];
  logsByDate: Map<string, DailyLog>;
  journalsByDate: Map<string, JournalEntry>;
  vitality: RollingVitality;
  growth: CityGrowth;
  onLoadDemoData: () => Promise<{
    logsAdded: number;
    journalsAdded: number;
    goalsAdded: number;
    experimentsAdded: number;
  }>;
  onClearDemoData: () => Promise<{
    logsRemoved: number;
    journalsRemoved: number;
    goalsRemoved: number;
    experimentsRemoved: number;
  }>;
  onImportBackup: (snapshot: FullStoreSnapshot) => Promise<void>;
  onSaveExperiment: (experiment: Experiment) => Promise<void>;
  onToggleExperimentAdherence: (experimentId: string, date: string) => Promise<void>;
  onPromoteExperimentToHabit: (experiment: Experiment) => Promise<void>;
  onOpenSleepSettings: () => void;
  onAddPlaybookSpark: (sparkLabel: string, pillar: Pillar) => Promise<string>;
}

const TARGET_OPTIONS: ReadonlyArray<{ id: TargetMetric | 'native'; label: string }> = [
  { id: 'native', label: 'Native' },
  { id: 'overall', label: 'Overall' },
  { id: 'physical', label: 'P' },
  { id: 'mental', label: 'M' },
  { id: 'spiritual', label: 'S' },
];

function signalTierLabel(tier: SignalTier): string {
  if (tier === 'clear_signal') return 'Clear Signal';
  if (tier === 'early_pattern') return 'Early Pattern';
  return 'Near Flat';
}

function LabPillarTag({ pillar, showName = false }: { pillar: Pillar; showName?: boolean }) {
  const info = PILLAR_INFO[pillar];
  const Icon = info.icon;
  return (
    <span className="inline-flex items-center gap-1 rounded border border-[#2D3340] bg-[#0E1014] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#F1F5F9] whitespace-nowrap shrink-0">
      <Icon className="w-3 h-3 text-[#CBD5E1]" aria-hidden="true" />
      <span>{info.letter}</span>
      {showName && <span className="font-sans font-normal text-[#94A3B8]">{info.label}</span>}
    </span>
  );
}

function HighlightedSnippet({ snippet, terms }: { snippet: string; terms: string[] }) {
  const cleanTerms = terms
    .map((t) => t.replace(/^not\s+/i, '').trim())
    .filter((t) => t.length >= 3);
  if (cleanTerms.length === 0) {
    return <span>{snippet}</span>;
  }

  const escaped = cleanTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = snippet.split(regex);

  return (
    <span>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark
            key={idx}
            className="rounded-sm bg-[#F1F5F9] px-1 py-0.2 font-medium text-[#0E1014]"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </span>
  );
}

function formatPillarDelta(val: number | null): string {
  if (val === null) return '—';
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}`;
}

export function LabTab({
  todayKey,
  devMode,
  allLogs,
  allJournals,
  habits,
  monthlyGoals,
  experiments,
  logsByDate,
  journalsByDate,
  onLoadDemoData,
  onClearDemoData,
  onImportBackup,
  onSaveExperiment,
  onToggleExperimentAdherence,
  onPromoteExperimentToHabit,
  onOpenSleepSettings,
  onAddPlaybookSpark,
}: LabTabProps) {
  const [labActive, setLabActive] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(LAB_ACTIVE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [workspaceTab, setWorkspaceTab] = useState<LabWorkspaceTab>('brief');
  const [trialPrefill, setTrialPrefill] = useState<TrialPrefillConfig | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roiTarget, setRoiTarget] = useState<TargetMetric | 'native'>('native');
  const [showInsufficientRoi, setShowInsufficientRoi] = useState(false);
  const [selectedSignalToken, setSelectedSignalToken] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null
  );
  const [busyAction, setBusyAction] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textMinerRef = useRef<HTMLElement | null>(null);

  const toggleLabActive = () => {
    setLabActive((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LAB_ACTIVE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage quota / private-mode restrictions
      }
      if (!next) {
        setWorkspaceTab('brief');
      }
      return next;
    });
  };

  const totalLoggedDays = useMemo(() => allLogs.filter(hasAnyPillarLogged).length, [allLogs]);
  const totalJournalEntries = useMemo(
    () => allJournals.filter(hasJournalContent).length,
    [allJournals]
  );

  const demoLogCount = useMemo(
    () => allLogs.filter((l) => l.isDemo === true).length,
    [allLogs]
  );
  const demoJournalCount = useMemo(
    () => allJournals.filter((j) => j.isDemo === true).length,
    [allJournals]
  );
  const demoGoalCount = useMemo(
    () => monthlyGoals.filter((g) => g.isDemo === true).length,
    [monthlyGoals]
  );
  const demoExpCount = useMemo(
    () => experiments.filter((e) => e.isDemo === true).length,
    [experiments]
  );
  const hasDemoData =
    demoLogCount > 0 || demoJournalCount > 0 || demoGoalCount > 0 || demoExpCount > 0;

  const weeklyBrief = useMemo(
    () => computeWeeklyBrief(logsByDate, habits, todayKey),
    [logsByDate, habits, todayKey]
  );

  const habitRoi = useMemo(
    () => computeHabitROI(allLogs, habits, roiTarget),
    [allLogs, habits, roiTarget]
  );

  const lagSignals = useMemo(
    () => computeNextDayLagSignals(logsByDate, habits),
    [logsByDate, habits]
  );

  const minedSignals = useMemo(
    () => mineJournalAndContextSignals(allLogs, journalsByDate),
    [allLogs, journalsByDate]
  );

  const withinDayShifts = useMemo(
    () => computeWithinDayShiftInsights(allLogs, habits, allJournals),
    [allLogs, habits, allJournals]
  );

  const actionPlaybook = useMemo(
    () =>
      buildActionPlaybook({
        todayKey,
        allLogs,
        logsByDate,
        journalsByDate,
        habits,
        minedSignals,
      }),
    [todayKey, allLogs, logsByDate, journalsByDate, habits, minedSignals]
  );

  const handleTriggerPlaybookAction = (action: PlaybookAction) => {
    if (action.type === 'launch_trial') {
      setLabActive(true);
      try {
        window.localStorage.setItem(LAB_ACTIVE_STORAGE_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
      setTrialPrefill({
        ...action.prefill,
        nonce: Date.now(),
      });
      setWorkspaceTab('trials');
      return;
    }

    if (action.type === 'open_sleep_settings') {
      onOpenSleepSettings();
      return;
    }

    if (action.type === 'inspect_evidence') {
      setWorkspaceTab('brief');
      setSelectedSignalToken(action.signalToken);
      window.setTimeout(() => {
        textMinerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }

    if (action.type === 'add_spark') {
      void onAddPlaybookSpark(action.sparkLabel, action.pillar).then((message) => {
        setActionNotice({ kind: 'info', text: message });
      });
    }
  };

  const selectedSignal: TextSignal | null = useMemo(() => {
    if (!selectedSignalToken) return null;
    return (
      minedSignals.energizers.find((s) => s.token === selectedSignalToken) ??
      minedSignals.drainers.find((s) => s.token === selectedSignalToken) ??
      null
    );
  }, [selectedSignalToken, minedSignals]);

  const handleLoadDemo = async () => {
    setBusyAction(true);
    setActionNotice(null);
    try {
      const res = await onLoadDemoData();
      setActionNotice({
        kind: 'info',
        text: `Loaded ${res.logsAdded} demo days, ${res.journalsAdded} journals, ${res.goalsAdded} goals, and ${res.experimentsAdded} demo trial (real entries untouched).`,
      });
      setMenuOpen(false);
    } catch (err) {
      setActionNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load demo dataset.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearDemo = async () => {
    setBusyAction(true);
    setActionNotice(null);
    try {
      const res = await onClearDemoData();
      setSelectedSignalToken(null);
      setActionNotice({
        kind: 'info',
        text: `Cleared ${res.logsRemoved} demo days, ${res.journalsRemoved} journals, ${res.goalsRemoved} goals, and ${res.experimentsRemoved} demo trial. Real entries preserved.`,
      });
      setMenuOpen(false);
    } catch (err) {
      setActionNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to clear demo records.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildTidyCsv(allLogs, habits, allJournals);
    triggerFileDownload(`terracast-tidy-${todayKey}.csv`, csv, 'text/csv;charset=utf-8');
    setActionNotice({
      kind: 'info',
      text: `Exported Tidy CSV (${allLogs.length} logged rows) ready for R, Quarto, or Excel.`,
    });
    setMenuOpen(false);
  };

  const handleExportJson = async () => {
    setBusyAction(true);
    try {
      const snapshot = await exportAllStores();
      const json = buildJsonBackup(snapshot);
      triggerFileDownload(
        `terracast-backup-${todayKey}.json`,
        json,
        'application/json;charset=utf-8'
      );
      setActionNotice({
        kind: 'info',
        text: `Exported complete 5-store JSON backup (${snapshot.dailyLogs.length} logs, ${snapshot.journalEntries.length} journals).`,
      });
      setMenuOpen(false);
    } catch (err) {
      setActionNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to export JSON backup.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusyAction(true);
    setActionNotice(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateJsonBackup(text);
      if (!parsed.ok) {
        setActionNotice({ kind: 'error', text: parsed.error });
        return;
      }
      await onImportBackup(parsed.snapshot);
      setActionNotice({
        kind: 'info',
        text: `Restored ${parsed.summary.dailyLogs} logs, ${parsed.summary.journalEntries} journals, and ${parsed.summary.habits} habits.`,
      });
      setMenuOpen(false);
    } catch (err) {
      setActionNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import JSON backup.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-5 text-[#F1F5F9]" data-testid="lab-view">
      {/* Hidden file input for JSON Backup import (strictly hidden so native text never renders) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFileChange}
        className="hidden"
        aria-label="Import Terracast JSON backup file"
        data-testid="import-json-input"
      />

      {/* Top Control Header — Iceberg Overview | Deep Dive */}
      <section
        aria-label="Insights controls"
        data-tour="lab-header"
        className="rounded-2xl border border-white/[0.07] bg-[#141820] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap">
              Insights
            </h1>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#94A3B8]">
              {totalLoggedDays}d logged · {totalJournalEntries} journals
              {hasDemoData ? ` · ${demoLogCount}d demo` : ''}
            </p>
          </div>

          {/* Clean Overview | Deep Dive Segmented Pill */}
          <div
            role="group"
            aria-label="Insights depth mode"
            data-testid="lab-activate-toggle"
            className="inline-flex items-center rounded-full bg-[#0E1014] border border-white/[0.08] p-0.5 shrink-0"
          >
            <button
              type="button"
              aria-pressed={!labActive}
              onClick={() => {
                if (labActive) toggleLabActive();
              }}
              className={`min-h-[30px] rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap touch-manipulation ${
                !labActive
                  ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              aria-pressed={labActive}
              onClick={() => {
                if (!labActive) toggleLabActive();
              }}
              className={`min-h-[30px] rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap touch-manipulation ${
                labActive
                  ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Deep Dive
            </button>
          </div>
        </div>

        {/* Clean Export / Backup utility pill row (no duplicate gear icon) */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span data-testid="lab-status-text" className="text-[11px] text-slate-400">
            {labActive ? 'Explorer, Slicer & Trials unlocked' : 'Plain-English summary & patterns'}
          </span>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            data-testid="lab-utility-menu-btn"
            className={`inline-flex items-center gap-1.5 min-h-[30px] rounded-full px-3 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
              menuOpen
                ? 'bg-[#F1F5F9] text-[#0E1014]'
                : 'bg-[#0E1014] text-slate-300 border border-white/[0.08] hover:border-slate-400 hover:text-[#F1F5F9]'
            }`}
          >
            <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Export / Backup</span>
          </button>
        </div>

        {/* Compact 4-pill Workbench Switcher revealed when Data Lab Active is ON */}
        {labActive && (
          <nav
            aria-label="Data Lab workbench"
            data-testid="lab-workbench-switcher"
            className="grid grid-cols-4 gap-1 rounded-lg border border-[#252A34] bg-[#0E1014] p-1"
          >
            {WORKBENCH_TABS.map((tab) => {
              const isCurrent = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspaceTab(tab.id)}
                  aria-current={isCurrent ? 'page' : undefined}
                  data-testid={`lab-subtab-${tab.id}`}
                  className={`min-h-[32px] rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Safety Net: if any isDemo records exist, keep Clear Demo Data reachable even when devMode is OFF */}
        {hasDemoData && !menuOpen && (
          <div
            data-testid="demo-safety-banner"
            className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-[#475569] bg-[#0E1014] px-3 py-2"
          >
            <span className="font-mono text-[11px] tabular-nums text-[#CBD5E1] truncate">
              Demo dataset active ({demoLogCount}d)
            </span>
            <button
              type="button"
              disabled={busyAction}
              onClick={handleClearDemo}
              data-testid="clear-demo-safety-btn"
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-[#161920] px-2.5 text-[11px] font-semibold text-[#F1F5F9] hover:bg-[#F1F5F9] hover:text-[#0E1014] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Clear Demo Data</span>
            </button>
          </div>
        )}

        {/* Compact Utility Panel (CSV/JSON Ownership + Dev-gated Demo Seeder) */}
        {menuOpen && (
          <div
            data-testid="lab-utility-panel"
            className="rounded-lg border border-[#2D3340] bg-[#0E1014] p-3 space-y-2"
          >
            <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
              <span>Local Data &amp; Exports</span>
              {hasDemoData && (
                <span className="font-mono tabular-nums text-[#E2E8F0]">
                  {demoLogCount} demo days active
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {devMode && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleLoadDemo}
                  data-testid="load-demo-btn"
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-[#2D3340] bg-[#161920] px-3 py-2 text-left text-xs font-medium text-[#F1F5F9] hover:border-[#94A3B8] disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <Database className="w-3.5 h-3.5 text-[#CBD5E1]" aria-hidden="true" />
                    Load 45-Day Demo Data
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">Non-destructive</span>
                </button>
              )}

              {hasDemoData && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleClearDemo}
                  data-testid="clear-demo-btn"
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-dashed border-[#64748B] bg-[#161920] px-3 py-2 text-left text-xs font-medium text-[#E2E8F0] hover:border-[#F1F5F9] disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="w-3.5 h-3.5 text-[#CBD5E1]" aria-hidden="true" />
                    Clear Demo Data
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">
                    Keeps real entries
                  </span>
                </button>
              )}

              <div
                className={`grid grid-cols-2 gap-1.5 ${
                  devMode || hasDemoData ? 'pt-1 border-t border-[#252A34]' : ''
                }`}
              >
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleExportCsv}
                  data-testid="export-csv-btn"
                  className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#2D3340] bg-[#161920] px-2.5 py-2 text-xs font-medium text-[#E2E8F0] hover:border-[#94A3B8] whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Export Tidy CSV
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleExportJson}
                  data-testid="export-json-btn"
                  className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#2D3340] bg-[#161920] px-2.5 py-2 text-xs font-medium text-[#E2E8F0] hover:border-[#94A3B8] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  JSON Backup
                </button>
              </div>

              <button
                type="button"
                disabled={busyAction}
                onClick={() => fileInputRef.current?.click()}
                data-testid="import-json-btn"
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#2D3340] bg-[#161920] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Import JSON Backup
              </button>
            </div>
          </div>
        )}

        {/* Action Feedback Line */}
        {actionNotice && (
          <div
            role="status"
            data-testid="lab-action-notice"
            className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
              actionNotice.kind === 'error'
                ? 'border-dashed border-[#CBD5E1] bg-[#0E1014] text-[#F1F5F9]'
                : 'border-[#2D3340] bg-[#0E1014] text-[#CBD5E1]'
            }`}
          >
            <span>{actionNotice.text}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="Dismiss notice"
              className="text-[#94A3B8] hover:text-[#F1F5F9] shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* Active Data Lab Workspaces */}
      {labActive && workspaceTab === 'explorer' && (
        <VisualExplorer
          todayKey={todayKey}
          allLogs={allLogs}
          habits={habits}
          logsByDate={logsByDate}
          journalsByDate={journalsByDate}
          minedSignals={minedSignals}
        />
      )}

      {labActive && workspaceTab === 'slice' && (
        <RetroSlicer
          todayKey={todayKey}
          allLogs={allLogs}
          allJournals={allJournals}
          habits={habits}
          minedSignals={minedSignals}
        />
      )}

      {labActive && workspaceTab === 'trials' && (
        <ExperimentRunner
          todayKey={todayKey}
          experiments={experiments}
          logsByDate={logsByDate}
          prefill={trialPrefill}
          onClearPrefill={() => setTrialPrefill(null)}
          onSaveExperiment={onSaveExperiment}
          onToggleAdherence={onToggleExperimentAdherence}
          onPromoteToHabit={onPromoteExperimentToHabit}
        />
      )}

      {/* Calm Overview / Brief Workspace */}
      {(!labActive || workspaceTab === 'brief') && (
      <>
      {/* Pass 9B — Actionable Playbook & Live Heads-Up Forecast */}
      <ActionPlaybookSection
        playbook={actionPlaybook}
        onTriggerAction={handleTriggerPlaybookAction}
      />

      {/* v1.0.4 — Within-Day Trajectory (AM -> PM), shown only when >= 4 paired days exist */}
      {withinDayShifts.unlocked && (
        <section
          aria-label="Within-Day Trajectory AM to PM"
          data-testid="within-day-trajectory-card"
          className="rounded-2xl border border-white/[0.07] bg-[#141820] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.07]">
            <h2 className="text-[13px] font-semibold tracking-tight text-[#F1F5F9]">
              Within-Day Trajectory (AM → PM)
            </h2>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {withinDayShifts.pairedDaysCount} paired days
            </span>
          </div>

          {/* Summary baseline bar */}
          <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-b border-white/[0.07] font-mono tabular-nums">
            <div className="px-3.5 py-2.5">
              <p className="text-[10px] text-slate-400">Avg AM</p>
              <p className="mt-0.5 text-base font-semibold text-[#E2E8F0]">
                {withinDayShifts.avgAmOverall !== null
                  ? withinDayShifts.avgAmOverall.toFixed(2)
                  : '—'}
              </p>
            </div>
            <div className="px-3.5 py-2.5">
              <p className="text-[10px] text-slate-400">Avg PM</p>
              <p className="mt-0.5 text-base font-semibold text-[#F8FAFC]">
                {withinDayShifts.avgPmOverall !== null
                  ? withinDayShifts.avgPmOverall.toFixed(2)
                  : '—'}
              </p>
            </div>
            <div className="px-3.5 py-2.5">
              <p className="text-[10px] text-slate-400">Avg Shift</p>
              <p className="mt-0.5 text-base font-semibold text-[#F8FAFC]">
                {withinDayShifts.avgOverallShift !== null
                  ? withinDayShifts.avgOverallShift > 0.04
                    ? `▲ +${withinDayShifts.avgOverallShift.toFixed(2)}`
                    : withinDayShifts.avgOverallShift < -0.04
                      ? `▼ ${withinDayShifts.avgOverallShift.toFixed(2)}`
                      : 'Steady'
                  : '—'}
              </p>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {/* Habit trajectory lifters & drainers */}
            {(withinDayShifts.habitTrajectoryLifters.length > 0 ||
              withinDayShifts.habitTrajectoryDrainers.length > 0) ? (
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-slate-400">
                  Habit impact on AM → PM shift
                </p>
                <div className="space-y-1.5">
                  {withinDayShifts.habitTrajectoryLifters.slice(0, 3).map((item) => (
                    <div
                      key={`lift-${item.habitId}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#0C0E12] px-3 py-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <LabPillarTag pillar={item.pillar} />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#F1F5F9] truncate">
                            {item.habitLabel}
                          </p>
                          <p className="font-mono text-[10px] tabular-nums text-slate-400">
                            done {item.meanShiftDone >= 0 ? '+' : ''}
                            {item.meanShiftDone.toFixed(1)} vs skip{' '}
                            {item.meanShiftSkipped >= 0 ? '+' : ''}
                            {item.meanShiftSkipped.toFixed(1)} · {item.nDone}d/{item.nSkipped}d
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#F8FAFC] whitespace-nowrap">
                        ▲ +{item.deltaShift.toFixed(1)} shift
                      </span>
                    </div>
                  ))}

                  {withinDayShifts.habitTrajectoryDrainers.slice(0, 2).map((item) => (
                    <div
                      key={`drain-${item.habitId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-white/[0.12] bg-[#0C0E12] px-3 py-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <LabPillarTag pillar={item.pillar} />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-300 truncate">
                            {item.habitLabel}
                          </p>
                          <p className="font-mono text-[10px] tabular-nums text-slate-400">
                            done {item.meanShiftDone >= 0 ? '+' : ''}
                            {item.meanShiftDone.toFixed(1)} vs skip{' '}
                            {item.meanShiftSkipped >= 0 ? '+' : ''}
                            {item.meanShiftSkipped.toFixed(1)} · {item.nDone}d/{item.nSkipped}d
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-300 whitespace-nowrap">
                        ▼ {item.deltaShift.toFixed(1)} shift
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-slate-400">
                Keep logging paired morning &amp; evening check-ins—habit shift differences will appear once both Done and Skipped samples reach n ≥ 3.
              </p>
            )}

            {/* Top Rough-Morning Rescue & Pure Sleep-to-Morning Baseline callouts */}
            {(withinDayShifts.roughMorningRescues[0] ||
              withinDayShifts.sleepToMorningBaselines[0]) && (
              <div className="space-y-2 border-t border-white/[0.07] pt-3">
                {withinDayShifts.roughMorningRescues[0] && (
                  <div className="rounded-xl bg-[#0C0E12] px-3 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                        Rough-Morning Rescue
                      </span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F8FAFC]">
                        ▲ +{withinDayShifts.roughMorningRescues[0].meanRescueShift.toFixed(1)} PM
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {withinDayShifts.roughMorningRescues[0].summary}
                    </p>
                  </div>
                )}

                {withinDayShifts.sleepToMorningBaselines[0] && (
                  <div className="rounded-xl bg-[#0C0E12] px-3 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Next-Morning Baseline (Lag +1 AM)
                      </span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F8FAFC]">
                        {withinDayShifts.sleepToMorningBaselines[0].delta >= 0 ? '▲ +' : '▼ '}
                        {withinDayShifts.sleepToMorningBaselines[0].delta.toFixed(1)} AM
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {withinDayShifts.sleepToMorningBaselines[0].summary}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Section 1 — This Week */}
      <section
        aria-label="This Week summary"
        data-testid="weekly-brief-section"
        className="rounded-2xl border border-white/[0.07] bg-[#141820] overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/[0.07]">
          <h2 className="text-[13px] font-semibold tracking-tight text-[#F1F5F9]">
            This Week
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {weeklyBrief.loggedDays7d}/7d · {weeklyBrief.unstickWins7d} unstick
          </span>
        </div>

        {/* Clean 3-column tabular P / M / S summary (High/Quiet badges guarded until >= 3 logged days) */}
        <div className="grid grid-cols-3 divide-x divide-white/[0.07]">
          {(['physical', 'mental', 'spiritual'] as const).map((pillar) => {
            const val = weeklyBrief.means7d[pillar];
            const showExtremes = weeklyBrief.loggedDays7d >= 3;
            const isStrongest = showExtremes && weeklyBrief.strongestPillar === pillar && val !== null;
            const isQuietest =
              showExtremes &&
              weeklyBrief.quietestPillar === pillar &&
              weeklyBrief.strongestPillar !== pillar &&
              val !== null;

            return (
              <div key={pillar} className="p-3.5">
                <div className="flex items-center justify-between gap-1">
                  <LabPillarTag pillar={pillar} />
                  {isStrongest && (
                    <span className="font-mono text-[10px] text-slate-200">▲ High</span>
                  )}
                  {isQuietest && (
                    <span className="font-mono text-[10px] text-slate-400">▼ Quiet</span>
                  )}
                </div>
                <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#F1F5F9]">
                  {val !== null ? val.toFixed(2) : '—'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">{PILLAR_INFO[pillar].label}</p>
              </div>
            );
          })}
        </div>

        {/* Quiet inline calibration note during cold start; crisp One-Lever Suggestion once unlocked */}
        {!weeklyBrief.unlocked ? (
          <div
            data-testid="one-lever-locked"
            className="border-t border-white/[0.07] px-4 py-3 text-xs leading-relaxed text-slate-400"
          >
            One-Lever Suggestion unlocks once 7 days are logged.
          </div>
        ) : (
          <div className="border-t border-white/[0.07] p-4">
            {weeklyBrief.oneLever ? (
              <div
                data-testid="one-lever-card"
                className="rounded-xl bg-[#0C0E12] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-400">
                    One-Lever Suggestion · Optional 7-Day Focus
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#F8FAFC] whitespace-nowrap">
                    ▲ +{weeklyBrief.oneLever.delta.toFixed(2)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <LabPillarTag pillar={weeklyBrief.oneLever.habitPillar} />
                  <p className="text-sm font-semibold text-[#F1F5F9]">
                    {weeklyBrief.oneLever.habitLabel}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">
                  {weeklyBrief.oneLever.rationale}
                </p>

                <p className="font-mono text-[11px] tabular-nums text-slate-400">
                  {signalTierLabel(weeklyBrief.oneLever.signalTier)} ·{' '}
                  {weeklyBrief.oneLever.isNextDayLag ? 'Next-day lag effect' : 'Same-day lift'} ·{' '}
                  {Math.round(weeklyBrief.oneLever.completionRate7d * 100)}% completed this week
                </p>
              </div>
            ) : (
              <div
                data-testid="one-lever-flat"
                className="rounded-xl bg-[#0C0E12] p-3.5 text-xs leading-relaxed text-slate-400"
              >
                No single habit stands out as a clear lift yet—keep logging naturally for a few more
                contrasting days.
              </div>
            )}
          </div>
        )}
      </section>

      {/* Pass 9B Visual 1 — 28-Day Vitality & Consistency Grid */}
      <VitalityConsistencyGrid
        todayKey={todayKey}
        logsByDate={logsByDate}
        journalsByDate={journalsByDate}
        habits={habits}
      />

      {/* Section 2 — What's Moving the Needle (Habit Impact + Discovered Thresholds) */}
      <section
        aria-label="What is moving the needle"
        data-testid="habit-roi-section"
        className="rounded-2xl border border-white/[0.07] bg-[#141820] overflow-hidden"
      >
        <div className="px-4 py-3.5 border-b border-white/[0.07] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F1F5F9]">What&apos;s Moving the Needle</h2>
            <span className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
              Skip ○ → Done ●
            </span>
          </div>

          {/* Interactive Target Metric Segmented Control */}
          <div
            role="group"
            aria-label="Filter Habit ROI target metric"
            className="grid grid-cols-5 gap-1 rounded-lg bg-[#0E1014] p-1 border border-[#252A34]"
          >
            {TARGET_OPTIONS.map((opt) => {
              const active = roiTarget === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRoiTarget(opt.id)}
                  aria-pressed={active}
                  className={`min-h-[30px] rounded-md px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Discovered Automatic Number & Time Thresholds */}
        {actionPlaybook.trackerThresholds.length > 0 && (
          <div
            data-testid="discovered-thresholds-strip"
            className="border-b border-white/[0.07] bg-[#11151D] px-4 py-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                Discovered Tipping Points
              </span>
              <span className="font-mono text-[10px] text-slate-500">Auto-threshold</span>
            </div>
            <ul className="space-y-1.5">
              {actionPlaybook.trackerThresholds.map((th) => (
                <li
                  key={`${th.trackerId}-${th.targetMetric}-${th.lagDays}`}
                  className="rounded-xl bg-[#0C0E12] px-3 py-2.5 flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-medium leading-snug text-[#F1F5F9]">
                      {th.summary}
                    </p>
                    <p className="font-mono text-[10.5px] tabular-nums text-slate-400">
                      {th.betterSide === 'above'
                        ? `≥ ${th.thresholdLabel}: ${th.aboveMean.toFixed(1)} vs < ${th.thresholdLabel}: ${th.belowMean.toFixed(1)}`
                        : `< ${th.thresholdLabel}: ${th.belowMean.toFixed(1)} vs ≥ ${th.thresholdLabel}: ${th.aboveMean.toFixed(1)}`}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#F8FAFC] whitespace-nowrap shrink-0">
                    ▲ +{th.delta.toFixed(1)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {habitRoi.ready.length > 0 ? (
          <HabitDumbbellPlot records={habitRoi.ready} />
        ) : (
          <div
            data-testid="habit-roi-empty"
            className="px-4 py-5 text-xs leading-relaxed text-[#94A3B8]"
          >
            Need at least 3 completed days and 3 skipped days per habit before displaying true lift
            bars. Zero noisy guesses are shown before contrast exists.
          </div>
        )}

        {/* Collapsed Insufficient Baseline Footer */}
        {habitRoi.insufficient.length > 0 && (
          <div className="border-t border-[#252A34] bg-[#12151B]">
            <button
              type="button"
              onClick={() => setShowInsufficientRoi((v) => !v)}
              aria-expanded={showInsufficientRoi}
              className="flex min-h-[38px] w-full items-center justify-between px-4 py-2 text-[11px] text-[#94A3B8] hover:text-[#E2E8F0]"
            >
              <span className="font-mono tabular-nums">
                Gathering baseline data for {habitRoi.insufficient.length}{' '}
                {habitRoi.insufficient.length === 1 ? 'habit' : 'habits'} (need 3+ done &amp; 3+
                skip days)
              </span>
              {showInsufficientRoi ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showInsufficientRoi && (
              <ul className="divide-y divide-[#252A34] border-t border-[#252A34] text-[11px]">
                {habitRoi.insufficient.map((item) => (
                  <li
                    key={item.habitId}
                    className="flex items-center justify-between gap-2 px-4 py-2 text-[#94A3B8]"
                  >
                    <span className="truncate">{item.habitLabel}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {item.nDone} done · {item.nSkipped} skip ({item.currentN}/{item.requiredN} min)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Section 3 — Next-Day Lag Signals (Day t -> t+1) */}
      <section
        aria-label="Next-Day Lag Signals"
        data-testid="lag-signals-section"
        className="rounded-2xl border border-white/[0.07] bg-[#141820] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.07]">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">Next-Day Lag · Day t → t+1</h2>
          <span className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
            {lagSignals.adjacentPairCount} adjacent pairs
          </span>
        </div>

        {lagSignals.topFindings.length > 0 ? (
          <ul className="divide-y divide-[#252A34]" data-testid="lag-signals-list">
            {lagSignals.topFindings.map((finding: LagFinding, idx: number) => {
              if (finding.kind === 'habit_to_pillar') {
                const isPos = finding.delta >= 0;
                const arrow = isPos ? '▲' : '▼';
                const signed = `${isPos ? '+' : ''}${finding.delta.toFixed(2)}`;
                return (
                  <li key={`hlag-${finding.habitId}-${finding.targetPillar}-${idx}`} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 text-xs text-[#F1F5F9]">
                        <span className="font-medium truncate">{finding.habitLabel}</span>
                        <span className="font-mono text-[10px] text-[#94A3B8] shrink-0">(t)</span>
                        <ArrowRight className="w-3 h-3 text-[#64748B] shrink-0" aria-hidden="true" />
                        <LabPillarTag pillar={finding.targetPillar} showName />
                        <span className="font-mono text-[10px] text-[#94A3B8] shrink-0">(t+1)</span>
                      </div>

                      <span className="font-mono text-xs font-semibold tabular-nums text-[#F8FAFC] whitespace-nowrap shrink-0">
                        {arrow} {signed}
                      </span>
                    </div>

                    <p className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                      <strong
                        className={
                          finding.signalTier === 'clear_signal'
                            ? 'font-semibold text-[#F1F5F9]'
                            : 'font-normal text-[#94A3B8]'
                        }
                      >
                        {signalTierLabel(finding.signalTier)}
                      </strong>{' '}
                      · {finding.pairs} pairs (done {finding.meanDone.toFixed(2)} vs skip{' '}
                      {finding.meanSkipped.toFixed(2)})
                    </p>
                  </li>
                );
              }

              // Pillar(t) -> Pillar(t+1) Pearson r
              const isPos = finding.r >= 0;
              const arrow = isPos ? '▲' : '▼';
              const signedR = `${isPos ? '+' : ''}${finding.r.toFixed(2)}`;
              return (
                <li
                  key={`plag-${finding.sourcePillar}-${finding.targetPillar}-${idx}`}
                  className="px-4 py-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 text-xs text-[#F1F5F9]">
                      <LabPillarTag pillar={finding.sourcePillar} showName />
                      <span className="font-mono text-[10px] text-[#94A3B8] shrink-0">(t)</span>
                      <ArrowRight className="w-3 h-3 text-[#64748B] shrink-0" aria-hidden="true" />
                      <LabPillarTag pillar={finding.targetPillar} showName />
                      <span className="font-mono text-[10px] text-[#94A3B8] shrink-0">(t+1)</span>
                    </div>

                    <span className="font-mono text-xs font-semibold tabular-nums text-[#F8FAFC] whitespace-nowrap shrink-0">
                      {arrow} r={signedR}
                    </span>
                  </div>

                  <p className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                    <strong
                      className={
                        finding.signalTier === 'clear_signal'
                          ? 'font-semibold text-[#F1F5F9]'
                          : 'font-normal text-[#94A3B8]'
                      }
                    >
                      {signalTierLabel(finding.signalTier)}
                    </strong>{' '}
                    · {finding.pairs} calendar-adjacent pairs
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <div
            data-testid="lag-signals-empty"
            className="px-4 py-5 text-xs leading-relaxed text-[#94A3B8]"
          >
            Lag signals unlock once consecutive calendar days accumulate (strictly adjacent Day t →
            Day t+1 pairs; missing gap days are skipped cleanly).
          </div>
        )}
      </section>

      {/* Section 4 — Journal & Context Signal Miner + Tap-to-Verify Evidence Drawer */}
      <section
        ref={textMinerRef}
        aria-label="Journal and Context Signal Miner"
        data-testid="text-miner-section"
        className="rounded-2xl border border-white/[0.07] bg-[#141820] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.07]">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">
            Journal &amp; Context Signal Miner
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
            Tap any signal to verify
          </span>
        </div>

        {minedSignals.energizers.length === 0 && minedSignals.drainers.length === 0 ? (
          <div
            data-testid="text-miner-empty"
            className="px-4 py-5 text-xs leading-relaxed text-[#94A3B8]"
          >
            Phrases and context tags appear here once a theme occurs across at least 3 distinct
            logged days with 3+ contrasting days. Negations like &ldquo;didn&rsquo;t sleep&rdquo;
            are tracked separately from positive mentions.
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-x divide-[#252A34]">
            {/* Energizers Column */}
            <div className="p-3 space-y-2" data-testid="miner-energizers-col">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#E2E8F0]">
                <span>▲ Energizers</span>
                <span className="tabular-nums text-[#94A3B8]">{minedSignals.energizers.length}</span>
              </div>

              {minedSignals.energizers.length === 0 ? (
                <p className="text-[11px] text-[#64748B] py-2">No clear energizers yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {minedSignals.energizers.map((sig) => {
                    const isSelected = selectedSignalToken === sig.token;
                    return (
                      <button
                        key={sig.token}
                        type="button"
                        onClick={() =>
                          setSelectedSignalToken((cur) => (cur === sig.token ? null : sig.token))
                        }
                        aria-expanded={isSelected}
                        data-testid={`signal-btn-${sig.token}`}
                        className={`flex min-h-[42px] w-full flex-col items-start justify-center rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                            : 'border-[#333B4A] bg-[#0E1014] text-[#F1F5F9] hover:border-[#94A3B8]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-medium truncate">{sig.label}</span>
                          <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0">
                            ▲ +{sig.delta.toFixed(2)}
                          </span>
                        </div>
                        <span
                          className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                            isSelected ? 'text-[#334155]' : 'text-[#94A3B8]'
                          }`}
                        >
                          {sig.nPresent}d · {signalTierLabel(sig.signalTier)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Drainers Column */}
            <div className="p-3 space-y-2" data-testid="miner-drainers-col">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#CBD5E1]">
                <span>▼ Drainers</span>
                <span className="tabular-nums text-[#94A3B8]">{minedSignals.drainers.length}</span>
              </div>

              {minedSignals.drainers.length === 0 ? (
                <p className="text-[11px] text-[#64748B] py-2">No clear drainers yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {minedSignals.drainers.map((sig) => {
                    const isSelected = selectedSignalToken === sig.token;
                    return (
                      <button
                        key={sig.token}
                        type="button"
                        onClick={() =>
                          setSelectedSignalToken((cur) => (cur === sig.token ? null : sig.token))
                        }
                        aria-expanded={isSelected}
                        data-testid={`signal-btn-${sig.token}`}
                        className={`flex min-h-[42px] w-full flex-col items-start justify-center rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                            : 'border-dashed border-[#475569] bg-[#0E1014] text-[#E2E8F0] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-medium truncate">{sig.label}</span>
                          <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0">
                            ▼ {sig.delta.toFixed(2)}
                          </span>
                        </div>
                        <span
                          className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                            isSelected ? 'text-[#334155]' : 'text-[#94A3B8]'
                          }`}
                        >
                          {sig.nPresent}d · {signalTierLabel(sig.signalTier)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Inline Tap-to-Verify Evidence Drawer */}
        {selectedSignal && (
          <div
            data-testid="evidence-drawer"
            className="border-t border-[#333B4A] bg-[#0E1014] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#F1F5F9]">
                  Evidence Audit · {selectedSignal.label}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                  {selectedSignal.delta >= 0 ? '▲ +' : '▼ '}
                  {selectedSignal.delta.toFixed(2)} overall · {selectedSignal.nPresent} matching
                  days vs {selectedSignal.nAbsent} other days ·{' '}
                  {signalTierLabel(selectedSignal.signalTier)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSignalToken(null)}
                aria-label="Close evidence drawer"
                data-testid="close-evidence-btn"
                className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md border border-[#2D3340] text-[#94A3B8] hover:border-[#94A3B8] hover:text-[#F1F5F9] shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Per-Pillar Lift Breakdown */}
            <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
              {(['physical', 'mental', 'spiritual'] as const).map((p) => (
                <div
                  key={p}
                  className="flex items-center justify-between rounded-md border border-[#252A34] bg-[#161920] px-2.5 py-1.5"
                >
                  <span className="text-[#94A3B8]">{PILLAR_INFO[p].letter}</span>
                  <span className="font-semibold text-[#F1F5F9]">
                    {formatPillarDelta(selectedSignal.pillarDeltas[p])}
                  </span>
                </div>
              ))}
            </div>

            {/* Matching Dates & Highlighted Snippets */}
            <div className="max-h-60 overflow-y-auto divide-y divide-[#252A34] rounded-lg border border-[#252A34] bg-[#161920]">
              {selectedSignal.evidence.map((item) => (
                <div key={item.date} className="p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                    <span className="font-medium text-[#E2E8F0]">
                      {formatTimelineDate(item.date, todayKey)}
                    </span>
                    <span className="text-[#94A3B8]">
                      P {item.physical ?? '–'} · M {item.mental ?? '–'} · S {item.spiritual ?? '–'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#CBD5E1]">
                    <HighlightedSnippet snippet={item.snippet} terms={item.matchedTerms} />
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      </>
      )}
    </div>
  );
}
