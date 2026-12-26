import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  buildCorrelationMatrix,
  computeHabitROI,
  extractTrackerNumericSeries,
  getLogMetricScore,
  mean,
  ordinaryLeastSquares,
  type CorrelationMatrixCell,
  type RegressionPoint,
  type SignalTier,
  type TargetMetric,
} from '../../engine/analytics';
import { computeDayOfWeekRhythm } from '../../engine/insights';
import {
  buildUnifiedJournalText,
  countJournalWords,
  type TextMiningResult,
  type TextSignal,
} from '../../engine/textMiner';
import { formatMinutesToTime12, isValidPillarScore } from '../../engine/vitality';
import type { DailyLog, Habit, JournalEntry, Pillar } from '../../types/models';
import {
  addCalendarDays,
  compareDateKeys,
  formatTimelineDate,
  getLastNCalendarDays,
} from '../../utils/dates';
import { PILLAR_INFO } from '../PillarBadge';
import {
  DayOfWeekRhythmChart,
  HabitDumbbellPlot,
  VitalityConsistencyGrid,
} from './LabVisuals';

interface VisualExplorerProps {
  todayKey: string;
  allLogs: DailyLog[];
  habits: Habit[];
  logsByDate: Map<string, DailyLog>;
  journalsByDate: Map<string, JournalEntry>;
  minedSignals: TextMiningResult;
}

type TimelineRange = '14d' | '30d' | 'all';

type RegressionVarId =
  | 'physical'
  | 'mental'
  | 'spiritual'
  | 'overall'
  | 'habits'
  | 'words'
  | 'next_mental'
  | 'next_physical';

const REGRESSION_VARS: ReadonlyArray<{ id: RegressionVarId; label: string; short: string }> = [
  { id: 'physical', label: 'Physical (1–5)', short: 'Physical' },
  { id: 'mental', label: 'Mental (1–5)', short: 'Mental' },
  { id: 'spiritual', label: 'Spiritual (1–5)', short: 'Spiritual' },
  { id: 'overall', label: 'Overall Vitality (1–5)', short: 'Overall' },
  { id: 'habits', label: 'Habits Completed', short: 'Habits' },
  { id: 'words', label: 'Journal Word Count', short: 'Words' },
  { id: 'next_mental', label: 'Next-Day Mental (t+1)', short: 'Mental (t+1)' },
  { id: 'next_physical', label: 'Next-Day Physical (t+1)', short: 'Physical (t+1)' },
];

function signalTierLabel(tier: SignalTier): string {
  if (tier === 'clear_signal') return 'Clear Signal';
  if (tier === 'early_pattern') return 'Early Pattern';
  return 'Near Flat';
}

function shortDateTick(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function getVarValue(
  log: DailyLog,
  varId: RegressionVarId,
  logsByDate: Map<string, DailyLog>,
  journalsByDate: Map<string, JournalEntry>
): number | null {
  if (varId === 'physical') return isValidPillarScore(log.physical) ? log.physical : null;
  if (varId === 'mental') return isValidPillarScore(log.mental) ? log.mental : null;
  if (varId === 'spiritual') return isValidPillarScore(log.spiritual) ? log.spiritual : null;
  if (varId === 'overall') return getLogMetricScore(log, 'overall');
  if (varId === 'habits') return log.completedHabitIds.length;
  if (varId === 'words') {
    const entry = journalsByDate.get(log.date);
    return entry ? countJournalWords(entry) : 0;
  }
  const nextLog = logsByDate.get(addCalendarDays(log.date, 1));
  if (!nextLog) return null;
  if (varId === 'next_mental') return isValidPillarScore(nextLog.mental) ? nextLog.mental : null;
  if (varId === 'next_physical') return isValidPillarScore(nextLog.physical) ? nextLog.physical : null;
  return null;
}

function deterministicJitter(dateKey: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < dateKey.length; i += 1) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967296 - 0.5) * 2; // -1..1
}

function formatPVal(p: number): string {
  if (p < 0.001) return 'p<0.001';
  return `p=${p.toFixed(3)}`;
}

function HighlightedMiniSnippet({ snippet, terms }: { snippet: string; terms: string[] }) {
  const cleanTerms = terms
    .map((t) => t.replace(/^not\s+/i, '').trim())
    .filter((t) => t.length >= 3);
  if (cleanTerms.length === 0) return <span>{snippet}</span>;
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

export function VisualExplorer({
  todayKey,
  allLogs,
  habits,
  logsByDate,
  journalsByDate,
  minedSignals,
}: VisualExplorerProps) {
  // Chart A state
  const [range, setRange] = useState<TimelineRange>('30d');
  const [showP, setShowP] = useState(true);
  const [showM, setShowM] = useState(true);
  const [showS, setShowS] = useState(true);
  const [showAvg, setShowAvg] = useState(true);
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);

  // Chart B state
  const [heatmapLag, setHeatmapLag] = useState<0 | 1>(0);
  const [selectedCell, setSelectedCell] = useState<CorrelationMatrixCell | null>(null);

  // Chart C state
  const [xVar, setXVar] = useState<string>('habits');
  const [yVar, setYVar] = useState<RegressionVarId>('overall');
  const [selectedDotDate, setSelectedDotDate] = useState<string | null>(null);

  // Chart D state
  const [selectedQuadrantToken, setSelectedQuadrantToken] = useState<string | null>(null);

  // Explorer Habit Dumbbell filter
  const [explorerRoiTarget, setExplorerRoiTarget] = useState<TargetMetric | 'native'>('native');

  const activeHabits = useMemo(() => habits.filter((h) => h.active), [habits]);
  const activeTypedTrackers = useMemo(
    () => activeHabits.filter((h) => h.inputType === 'number' || h.inputType === 'time'),
    [activeHabits]
  );

  const xAxisOptions = useMemo(() => {
    const trackerOpts = activeTypedTrackers.map((h) => ({
      id: `tracker:${h.id}`,
      label:
        h.inputType === 'time'
          ? `${h.label} (Time)`
          : h.unit
            ? `${h.label} (${h.unit})`
            : `${h.label} (Number)`,
      short: h.label,
    }));
    return [...REGRESSION_VARS, ...trackerOpts];
  }, [activeTypedTrackers]);

  const effectiveXVar = xAxisOptions.some((o) => o.id === xVar) ? xVar : 'habits';
  const selectedXTracker = useMemo(() => {
    if (!effectiveXVar.startsWith('tracker:')) return null;
    const tid = effectiveXVar.slice('tracker:'.length);
    return activeTypedTrackers.find((h) => h.id === tid) ?? null;
  }, [effectiveXVar, activeTypedTrackers]);

  const dayOfWeekRhythm = useMemo(() => computeDayOfWeekRhythm(allLogs), [allLogs]);

  const explorerHabitRoi = useMemo(
    () => computeHabitROI(allLogs, habits, explorerRoiTarget),
    [allLogs, habits, explorerRoiTarget]
  );

  // Dynamic 7-day vs prior 7-day trend takeaway for Timeline header
  const timelineTrendTakeaway = useMemo(() => {
    const recentDates = getLastNCalendarDays(todayKey, 7);
    const priorAnchor = addCalendarDays(todayKey, -7);
    const priorDates = getLastNCalendarDays(priorAnchor, 7);

    const recentVals: number[] = [];
    for (const d of recentDates) {
      const log = logsByDate.get(d);
      const ov = log ? getLogMetricScore(log, 'overall') : null;
      if (ov !== null) recentVals.push(ov);
    }

    const priorVals: number[] = [];
    for (const d of priorDates) {
      const log = logsByDate.get(d);
      const ov = log ? getLogMetricScore(log, 'overall') : null;
      if (ov !== null) priorVals.push(ov);
    }

    if (recentVals.length === 0) {
      return 'No check-ins logged in the last 7 days yet.';
    }
    const recentMean = mean(recentVals);
    if (priorVals.length < 2) {
      return `7-day overall mean: ${recentMean.toFixed(2)} (${recentVals.length}d logged · prior week calibrating)`;
    }
    const priorMean = mean(priorVals);
    const diff = recentMean - priorMean;
    const arrow = diff >= 0.05 ? '▲' : diff <= -0.05 ? '▼' : '●';
    const sign = diff >= 0 ? '+' : '';
    return `7-day overall trend: ${arrow} ${sign}${diff.toFixed(2)} vs prior week (${recentMean.toFixed(2)} vs ${priorMean.toFixed(2)})`;
  }, [logsByDate, todayKey]);

  // -------------------------------------------------------------------------
  // CHART A: Calendar-true timeline dates & rolling 7d average
  // -------------------------------------------------------------------------
  const timelineDates = useMemo(() => {
    const sorted = [...allLogs]
      .filter(
        (l) =>
          isValidPillarScore(l.physical) ||
          isValidPillarScore(l.mental) ||
          isValidPillarScore(l.spiritual) ||
          l.completedHabitIds.length > 0
      )
      .sort((a, b) => compareDateKeys(a.date, b.date));

    const anchor = sorted.length > 0 ? sorted[sorted.length - 1].date : todayKey;
    if (range === '14d') return getLastNCalendarDays(anchor, 14);
    if (range === '30d') return getLastNCalendarDays(anchor, 30);

    if (sorted.length === 0) return getLastNCalendarDays(todayKey, 14);
    const earliest = sorted[0].date;
    const dates: string[] = [];
    let cur = earliest;
    let safety = 0;
    while (compareDateKeys(cur, anchor) <= 0 && safety < 180) {
      dates.push(cur);
      cur = addCalendarDays(cur, 1);
      safety += 1;
    }
    return dates.length >= 2 ? dates : getLastNCalendarDays(anchor, 14);
  }, [allLogs, range, todayKey]);

  const timelineSeries = useMemo(() => {
    const activeIds = new Set(activeHabits.map((h) => h.id));
    const denom = Math.max(1, activeIds.size);

    return timelineDates.map((date) => {
      const log = logsByDate.get(date);
      const p = log && isValidPillarScore(log.physical) ? log.physical : null;
      const m = log && isValidPillarScore(log.mental) ? log.mental : null;
      const s = log && isValidPillarScore(log.spiritual) ? log.spiritual : null;

      // 7-day rolling overall mean strictly over logged days in [date-6..date]
      const winDates = getLastNCalendarDays(date, 7);
      const winVals: number[] = [];
      for (const wd of winDates) {
        const wlog = logsByDate.get(wd);
        if (!wlog) continue;
        const ov = getLogMetricScore(wlog, 'overall');
        if (ov !== null) winVals.push(ov);
      }
      const rolling7d =
        winVals.length >= 2
          ? winVals.reduce((acc, v) => acc + v, 0) / winVals.length
          : null;

      const completedCount = log
        ? log.completedHabitIds.filter((id) => activeIds.has(id)).length
        : 0;

      return {
        date,
        log,
        p,
        m,
        s,
        rolling7d,
        habitRatio: log ? Math.min(1, completedCount / denom) : 0,
        completedCount,
      };
    });
  }, [timelineDates, logsByDate, activeHabits]);

  const activeInspected = useMemo(() => {
    if (inspectedDate) {
      const found = timelineSeries.find((pt) => pt.date === inspectedDate);
      if (found) return found;
    }
    for (let i = timelineSeries.length - 1; i >= 0; i -= 1) {
      const pt = timelineSeries[i];
      if (pt.p !== null || pt.m !== null || pt.s !== null) return pt;
    }
    return timelineSeries[timelineSeries.length - 1] ?? null;
  }, [inspectedDate, timelineSeries]);

  // SVG Geometry for Chart A (extra right padding for direct end-of-line P / M / S badges)
  const tlW = 360;
  const tlH = 196;
  const tlPadL = 24;
  const tlPadR = 26;
  const tlPadT = 12;
  const tlPlotH = 122; // y from 12 to 134
  const tlStripY = 148;
  const tlStripH = 22;
  const tlInnerW = tlW - tlPadL - tlPadR;

  const tlX = (idx: number) =>
    timelineSeries.length <= 1
      ? tlPadL + tlInnerW / 2
      : tlPadL + (idx / (timelineSeries.length - 1)) * tlInnerW;
  const tlY = (val: number) => tlPadT + ((5 - val) / 4) * tlPlotH;

  // Compute collision-free end-of-line P / M / S badge positions
  const endLineBadges = useMemo(() => {
    const raw: Array<{ key: 'P' | 'M' | 'S'; y: number; x: number; fill: string; stroke: string; textFill: string }> = [];
    const findLast = (getter: (pt: (typeof timelineSeries)[number]) => number | null) => {
      for (let i = timelineSeries.length - 1; i >= 0; i -= 1) {
        const v = getter(timelineSeries[i]);
        if (v !== null) return { idx: i, val: v };
      }
      return null;
    };

    if (showP) {
      const lastP = findLast((pt) => pt.p);
      if (lastP) {
        raw.push({
          key: 'P',
          x: tlW - tlPadR + 12,
          y: tlY(lastP.val),
          fill: '#F8FAFC',
          stroke: '#F8FAFC',
          textFill: '#0E1014',
        });
      }
    }
    if (showM) {
      const lastM = findLast((pt) => pt.m);
      if (lastM) {
        raw.push({
          key: 'M',
          x: tlW - tlPadR + 12,
          y: tlY(lastM.val),
          fill: '#0E1014',
          stroke: '#CBD5E1',
          textFill: '#F1F5F9',
        });
      }
    }
    if (showS) {
      const lastS = findLast((pt) => pt.s);
      if (lastS) {
        raw.push({
          key: 'S',
          x: tlW - tlPadR + 12,
          y: tlY(lastS.val),
          fill: '#1E232D',
          stroke: '#94A3B8',
          textFill: '#E2E8F0',
        });
      }
    }

    raw.sort((a, b) => a.y - b.y);
    const minGap = 13;
    for (let i = 1; i < raw.length; i += 1) {
      if (raw[i].y - raw[i - 1].y < minGap) {
        raw[i].y = Math.min(tlPadT + tlPlotH - 4, raw[i - 1].y + minGap);
      }
    }
    return raw;
  }, [timelineSeries, showP, showM, showS]);

  const buildGapSafePath = (vals: ReadonlyArray<number | null>): string => {
    let d = '';
    let drawing = false;
    vals.forEach((v, idx) => {
      if (v === null) {
        drawing = false;
        return;
      }
      const x = tlX(idx).toFixed(1);
      const y = tlY(v).toFixed(1);
      d += drawing ? ` L ${x} ${y}` : ` M ${x} ${y}`;
      drawing = true;
    });
    return d.trim();
  };

  // -------------------------------------------------------------------------
  // CHART B: Habit & Signal Heatmap (Lag 0 / Lag +1)
  // -------------------------------------------------------------------------
  const topFourSignals = useMemo(() => {
    const merged = [...minedSignals.energizers, ...minedSignals.drainers];
    merged.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    return merged.slice(0, 4);
  }, [minedSignals]);

  const heatmapRows = useMemo(
    () => buildCorrelationMatrix(allLogs, habits, topFourSignals, journalsByDate, heatmapLag),
    [allLogs, habits, topFourSignals, journalsByDate, heatmapLag]
  );

  // -------------------------------------------------------------------------
  // CHART C: Scatter + OLS Regression Sandbox
  // -------------------------------------------------------------------------
  const scatterData = useMemo(() => {
    const pts: RegressionPoint[] = [];
    if (selectedXTracker) {
      const { points } = extractTrackerNumericSeries(allLogs, selectedXTracker);
      for (const pt of points) {
        const yv = getVarValue(pt.log, yVar, logsByDate, journalsByDate);
        if (yv !== null) {
          pts.push({ x: pt.x, y: yv, date: pt.log.date });
        }
      }
    } else {
      for (const log of allLogs) {
        const xv = getVarValue(log, effectiveXVar as RegressionVarId, logsByDate, journalsByDate);
        const yv = getVarValue(log, yVar, logsByDate, journalsByDate);
        if (xv !== null && yv !== null) {
          pts.push({ x: xv, y: yv, date: log.date });
        }
      }
    }
    const ols = ordinaryLeastSquares(pts);
    return { pts, ols };
  }, [allLogs, effectiveXVar, selectedXTracker, yVar, logsByDate, journalsByDate]);

  const formatScatterXVal = (v: number): string => {
    if (selectedXTracker?.inputType === 'time') {
      return formatMinutesToTime12(v);
    }
    const base = v.toFixed(v % 1 === 0 ? 0 : 1);
    return selectedXTracker?.unit ? `${base} ${selectedXTracker.unit}` : base;
  };

  const selectedScatterPoint = useMemo(() => {
    if (!selectedDotDate) return null;
    return scatterData.pts.find((p) => p.date === selectedDotDate) ?? null;
  }, [selectedDotDate, scatterData.pts]);

  // -------------------------------------------------------------------------
  // CHART D: Journal Signal Quadrant
  // -------------------------------------------------------------------------
  const allQuadrantSignals = useMemo(
    () => [...minedSignals.energizers, ...minedSignals.drainers],
    [minedSignals]
  );

  const selectedQuadrantSignal: TextSignal | null = useMemo(() => {
    if (!selectedQuadrantToken) return null;
    return allQuadrantSignals.find((s) => s.token === selectedQuadrantToken) ?? null;
  }, [selectedQuadrantToken, allQuadrantSignals]);

  return (
    <div className="space-y-4" data-testid="lab-explorer-workspace">
      {/* ================================================================= */}
      {/* A. MULTI-LAYER VITALITY TIMELINE                                  */}
      {/* ================================================================= */}
      <section
        aria-label="Multi-Layer Vitality Timeline"
        data-testid="explorer-timeline-section"
        className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#252A34] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F1F5F9]">Multi-Layer Vitality Timeline</h2>
            <div
              role="group"
              aria-label="Timeline window"
              className="inline-flex rounded-md border border-[#252A34] bg-[#0E1014] p-0.5"
            >
              {(['14d', '30d', 'all'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  aria-pressed={range === r}
                  data-testid={`timeline-range-${r}`}
                  className={`min-h-[26px] rounded px-2 font-mono text-[10px] uppercase transition-colors ${
                    range === r
                      ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {r === 'all' ? 'All' : r}
                </button>
              ))}
            </div>
          </div>

          <p
            data-testid="timeline-trend-takeaway"
            className="font-mono text-[11px] tabular-nums text-[#E2E8F0]"
          >
            {timelineTrendTakeaway}
          </p>

          {/* Series Toggles with Monochrome Shape & Dash Legend */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowP((v) => !v)}
              aria-pressed={showP}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition-colors ${
                showP
                  ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'border-[#2D3340] bg-[#0E1014] text-[#94A3B8]'
              }`}
            >
              <span>●</span>
              <span>P Solid</span>
            </button>

            <button
              type="button"
              onClick={() => setShowM((v) => !v)}
              aria-pressed={showM}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition-colors ${
                showM
                  ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'border-[#2D3340] bg-[#0E1014] text-[#94A3B8]'
              }`}
            >
              <span>■</span>
              <span>M Dashed</span>
            </button>

            <button
              type="button"
              onClick={() => setShowS((v) => !v)}
              aria-pressed={showS}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition-colors ${
                showS
                  ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'border-[#2D3340] bg-[#0E1014] text-[#94A3B8]'
              }`}
            >
              <span>▲</span>
              <span>S Dotted</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAvg((v) => !v)}
              aria-pressed={showAvg}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition-colors ${
                showAvg
                  ? 'border-[#94A3B8] bg-[#252A34] text-[#F1F5F9] font-semibold'
                  : 'border-[#2D3340] bg-[#0E1014] text-[#94A3B8]'
              }`}
            >
              <span>—</span>
              <span>7d Avg</span>
            </button>
          </div>
        </div>

        <div className="p-3 bg-[#0E1014]">
          <svg
            viewBox={`0 0 ${tlW} ${tlH}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Vitality timeline across Physical, Mental, and Spiritual scores with Steady Zone band and habit density bars"
            data-testid="timeline-svg"
          >
            <defs>
              <pattern
                id="steady-zone-hatch"
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line x1="0" y1="0" x2="0" y2="6" stroke="#252C38" strokeWidth="1" />
              </pattern>
            </defs>

            {/* Subtle hatched Steady Zone band (3.5 - 5.0) */}
            <rect
              x={tlPadL}
              y={tlY(5)}
              width={tlInnerW}
              height={tlY(3.5) - tlY(5)}
              fill="url(#steady-zone-hatch)"
              opacity="0.85"
            />
            <line
              x1={tlPadL}
              x2={tlW - tlPadR}
              y1={tlY(3.5)}
              y2={tlY(3.5)}
              stroke="#3B4456"
              strokeDasharray="3 3"
              strokeWidth="0.9"
            />
            <text
              x={tlPadL + 4}
              y={tlY(5) + 9}
              fill="#64748B"
              fontSize="7.5"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              Steady 3.5+
            </text>

            {/* Horizontal grid lines 1..5 */}
            {[1, 2, 3, 4, 5].map((tick) => {
              const y = tlY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={tlPadL}
                    x2={tlW - tlPadR}
                    y1={y}
                    y2={y}
                    stroke={tick === 3 ? '#333B4A' : '#1E232D'}
                    strokeDasharray={tick === 3 ? '3 3' : undefined}
                    strokeWidth="1"
                  />
                  <text
                    x={tlPadL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="#94A3B8"
                    fontSize="9"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* 7d Rolling Average thick soft underlay */}
            {showAvg && (
              <path
                d={buildGapSafePath(timelineSeries.map((pt) => pt.rolling7d))}
                fill="none"
                stroke="#475569"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Physical: Solid line + filled circles */}
            {showP && (
              <>
                <path
                  d={buildGapSafePath(timelineSeries.map((pt) => pt.p))}
                  fill="none"
                  stroke="#F8FAFC"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                {timelineSeries.map((pt, idx) =>
                  pt.p !== null ? (
                    <circle
                      key={`p-${pt.date}`}
                      cx={tlX(idx)}
                      cy={tlY(pt.p)}
                      r={timelineSeries.length > 35 ? 2 : 2.6}
                      fill="#F8FAFC"
                    />
                  ) : null
                )}
              </>
            )}

            {/* Mental: Dashed line (5 3) + hollow framed squares */}
            {showM && (
              <>
                <path
                  d={buildGapSafePath(timelineSeries.map((pt) => pt.m))}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth="1.5"
                  strokeDasharray="5 3"
                  strokeLinejoin="round"
                />
                {timelineSeries.map((pt, idx) =>
                  pt.m !== null ? (
                    <rect
                      key={`m-${pt.date}`}
                      x={tlX(idx) - 2.3}
                      y={tlY(pt.m) - 2.3}
                      width="4.6"
                      height="4.6"
                      fill="#0E1014"
                      stroke="#CBD5E1"
                      strokeWidth="1.4"
                    />
                  ) : null
                )}
              </>
            )}

            {/* Spiritual: Dotted line (2 3) + triangles */}
            {showS && (
              <>
                <path
                  d={buildGapSafePath(timelineSeries.map((pt) => pt.s))}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="1.6"
                  strokeDasharray="2 3"
                  strokeLinecap="round"
                />
                {timelineSeries.map((pt, idx) => {
                  if (pt.s === null) return null;
                  const cx = tlX(idx);
                  const cy = tlY(pt.s);
                  return (
                    <polygon
                      key={`s-${pt.date}`}
                      points={`${cx},${cy - 3.2} ${cx + 2.9},${cy + 2.4} ${cx - 2.9},${cy + 2.4}`}
                      fill="#0E1014"
                      stroke="#E2E8F0"
                      strokeWidth="1.2"
                    />
                  );
                })}
              </>
            )}

            {/* Habit Density Strip Divider + Bars */}
            <line
              x1={tlPadL}
              x2={tlW - tlPadR}
              y1={tlStripY - 4}
              y2={tlStripY - 4}
              stroke="#252A34"
              strokeWidth="1"
            />
            <text
              x={tlPadL - 6}
              y={tlStripY + tlStripH - 5}
              textAnchor="end"
              fill="#64748B"
              fontSize="8"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              H
            </text>
            {timelineSeries.map((pt, idx) => {
              const barW = Math.max(2, Math.min(8, tlInnerW / Math.max(1, timelineSeries.length) - 1.5));
              const h = pt.habitRatio * tlStripH;
              const x = tlX(idx) - barW / 2;
              const isSel = activeInspected?.date === pt.date;
              return (
                <rect
                  key={`hb-${pt.date}`}
                  x={x}
                  y={tlStripY + (tlStripH - h)}
                  width={barW}
                  height={Math.max(pt.log ? 1.5 : 0, h)}
                  rx="1"
                  fill={isSel ? '#F8FAFC' : '#64748B'}
                  opacity={pt.log ? 0.9 : 0}
                />
              );
            })}

            {/* Selected vertical cursor */}
            {activeInspected && (() => {
              const idx = timelineSeries.findIndex((p) => p.date === activeInspected.date);
              if (idx < 0) return null;
              const x = tlX(idx);
              return (
                <line
                  x1={x}
                  x2={x}
                  y1={tlPadT}
                  y2={tlStripY + tlStripH}
                  stroke="#F1F5F9"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                  opacity="0.7"
                />
              );
            })()}

            {/* X-axis start, middle, end date ticks */}
            {[0, Math.floor((timelineSeries.length - 1) / 2), timelineSeries.length - 1]
              .filter((v, i, a) => v >= 0 && a.indexOf(v) === i)
              .map((idx) => (
                <text
                  key={`xt-${idx}`}
                  x={tlX(idx)}
                  y={tlH - 4}
                  textAnchor={idx === 0 ? 'start' : idx === timelineSeries.length - 1 ? 'end' : 'middle'}
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {shortDateTick(timelineSeries[idx].date)}
                </text>
              ))}

            {/* Direct end-of-line P / M / S badges */}
            {endLineBadges.map((badge) => (
              <g key={`end-badge-${badge.key}`} data-testid={`timeline-end-badge-${badge.key}`}>
                <rect
                  x={badge.x - 6}
                  y={badge.y - 5.5}
                  width="12"
                  height="11"
                  rx="2"
                  fill={badge.fill}
                  stroke={badge.stroke}
                  strokeWidth="1"
                />
                <text
                  x={badge.x}
                  y={badge.y + 3}
                  textAnchor="middle"
                  fill={badge.textFill}
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {badge.key}
                </text>
              </g>
            ))}

            {/* Invisible tap columns for crisp touch/click day inspection */}
            {timelineSeries.map((pt, idx) => {
              const step = tlInnerW / Math.max(1, timelineSeries.length - 1);
              const hitX = Math.max(tlPadL, tlX(idx) - step / 2);
              const hitW = Math.max(6, step);
              return (
                <rect
                  key={`hit-${pt.date}`}
                  x={hitX}
                  y={tlPadT}
                  width={hitW}
                  height={tlStripY + tlStripH - tlPadT}
                  fill="transparent"
                  className="cursor-pointer"
                  onClick={() => setInspectedDate(pt.date)}
                />
              );
            })}
          </svg>
        </div>

        {/* Tap-to-Inspect Day Readout Strip */}
        {activeInspected && (
          <div
            data-testid="timeline-inspect-readout"
            className="border-t border-[#252A34] bg-[#12151B] px-4 py-2.5 space-y-1"
          >
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
              <span className="font-semibold text-[#F1F5F9]">
                {formatTimelineDate(activeInspected.date, todayKey)}
              </span>
              <span className="text-[#CBD5E1]">
                P {activeInspected.p ?? '–'} · M {activeInspected.m ?? '–'} · S{' '}
                {activeInspected.s ?? '–'} · {activeInspected.completedCount}/{activeHabits.length}h
              </span>
            </div>
            {activeInspected.log?.contextTags && activeInspected.log.contextTags.length > 0 && (
              <p className="font-mono text-[10px] text-[#94A3B8] truncate">
                Tags: {activeInspected.log.contextTags.join(' · ')}
              </p>
            )}
            <p className="text-[11px] text-[#94A3B8] truncate">
              {buildUnifiedJournalText(journalsByDate.get(activeInspected.date)) ||
                (activeInspected.log ? 'No journal note logged.' : 'Unlogged calendar gap day.')}
            </p>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* PASS 9B: 28-DAY VITALITY & CONSISTENCY GRID                       */}
      {/* ================================================================= */}
      <VitalityConsistencyGrid
        todayKey={todayKey}
        logsByDate={logsByDate}
        journalsByDate={journalsByDate}
        habits={habits}
      />

      {/* ================================================================= */}
      {/* PASS 9B: DAY-OF-WEEK RHYTHM CHART                                 */}
      {/* ================================================================= */}
      <DayOfWeekRhythmChart rhythm={dayOfWeekRhythm} />

      {/* ================================================================= */}
      {/* PASS 9B: HABIT IMPACT DUMBBELL PLOT                               */}
      {/* ================================================================= */}
      <section
        aria-label="Habit Impact Dumbbell Plot"
        data-testid="explorer-dumbbell-section"
        className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#252A34] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F1F5F9]">Habit Impact Dumbbell Plot</h2>
            <span className="font-mono text-[10px] text-[#94A3B8]">Skip ○ → Done ●</span>
          </div>
          <div
            role="group"
            aria-label="Filter Dumbbell Plot target metric"
            className="grid grid-cols-5 gap-1 rounded-lg bg-[#0E1014] p-1 border border-[#252A34]"
          >
            {(
              [
                { id: 'native', label: 'Native' },
                { id: 'overall', label: 'Overall' },
                { id: 'physical', label: 'P' },
                { id: 'mental', label: 'M' },
                { id: 'spiritual', label: 'S' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setExplorerRoiTarget(opt.id)}
                aria-pressed={explorerRoiTarget === opt.id}
                className={`min-h-[28px] rounded-md px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  explorerRoiTarget === opt.id
                    ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        {explorerHabitRoi.ready.length > 0 ? (
          <HabitDumbbellPlot records={explorerHabitRoi.ready} />
        ) : (
          <div className="px-4 py-5 text-xs leading-relaxed text-[#94A3B8]">
            Need at least 3 completed days and 3 skipped days per habit before plotting skip-vs-done
            dumbbells.
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* B. HABIT & SIGNAL HEATMAP (LAG 0 / LAG +1)                        */}
      {/* ================================================================= */}
      <section
        aria-label="Habit and Signal Lift Heatmap"
        data-testid="explorer-heatmap-section"
        className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#252A34] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#F1F5F9]">Habit &amp; Signal Heatmap</h2>
            <span className="font-mono text-[10px] text-[#94A3B8]">Tap any cell</span>
          </div>

          <div
            role="group"
            aria-label="Heatmap lag mode"
            className="grid grid-cols-2 gap-1 rounded-lg border border-[#252A34] bg-[#0E1014] p-1"
          >
            <button
              type="button"
              onClick={() => {
                setHeatmapLag(0);
                setSelectedCell(null);
              }}
              aria-pressed={heatmapLag === 0}
              data-testid="heatmap-lag-0"
              className={`min-h-[30px] rounded-md text-[11px] font-medium transition-colors ${
                heatmapLag === 0
                  ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Same-Day (Lag 0)
            </button>
            <button
              type="button"
              onClick={() => {
                setHeatmapLag(1);
                setSelectedCell(null);
              }}
              aria-pressed={heatmapLag === 1}
              data-testid="heatmap-lag-1"
              className={`min-h-[30px] rounded-md text-[11px] font-medium transition-colors ${
                heatmapLag === 1
                  ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Next-Day (Lag +1)
            </button>
          </div>
        </div>

        <div className="p-3 bg-[#0E1014] space-y-1.5">
          {/* Column Header */}
          <div className="grid grid-cols-[1fr_56px_56px_56px] gap-1.5 items-center px-1 pb-1 font-mono text-[10px] text-[#94A3B8]">
            <span>Driver ({heatmapLag === 0 ? 'Day t' : 't → t+1'})</span>
            <span className="text-center">● P</span>
            <span className="text-center">■ M</span>
            <span className="text-center">▲ S</span>
          </div>

          {heatmapRows.map((row) => (
            <div
              key={`${row.kind}-${row.id}`}
              className="grid grid-cols-[1fr_56px_56px_56px] gap-1.5 items-center"
            >
              <div className="min-w-0 pr-1">
                <p className="text-[11px] text-[#E2E8F0] truncate">
                  {row.label}
                </p>
                <span className="font-mono text-[9px] text-[#64748B]">
                  {row.kind === 'habit' ? 'Habit' : 'Signal'}
                </span>
              </div>

              {(['physical', 'mental', 'spiritual'] as const).map((pillar) => {
                const cell = row.cells[pillar];
                const res = cell.result;
                const isSelected =
                  selectedCell?.rowId === cell.rowId && selectedCell?.pillar === cell.pillar;

                if (res.status !== 'ok') {
                  return (
                    <button
                      key={pillar}
                      type="button"
                      onClick={() => setSelectedCell(cell)}
                      data-testid={`heatmap-cell-${row.id}-${pillar}`}
                      className={`h-9 rounded-md border text-center font-mono text-[11px] tabular-nums transition-colors ${
                        isSelected
                          ? 'border-[#F1F5F9] bg-[#252A34] text-[#F1F5F9]'
                          : 'border-[#1E232D] bg-[#14171D] text-[#64748B]'
                      }`}
                    >
                      —
                    </button>
                  );
                }

                const delta = res.delta;
                const isPos = delta >= 0;
                const mag = Math.abs(delta);
                const isClear = res.signalTier === 'clear_signal';

                // Pure monochrome-safe luminance scale + dashed outline for negative cells
                let bgClass = 'bg-[#1A1F28] text-[#CBD5E1]';
                if (isPos && mag >= 0.7) {
                  bgClass = 'bg-[#F1F5F9] text-[#0E1014] font-semibold';
                } else if (isPos && mag >= 0.35) {
                  bgClass = 'bg-[#94A3B8] text-[#0E1014] font-semibold';
                } else if (!isPos && mag >= 0.7) {
                  bgClass = 'bg-[#090B0E] text-[#F1F5F9] font-semibold';
                } else if (!isPos && mag >= 0.35) {
                  bgClass = 'bg-[#12151B] text-[#E2E8F0]';
                }

                const borderClass = isSelected
                  ? 'border-2 border-[#FFFFFF] ring-1 ring-[#FFFFFF]'
                  : isClear
                    ? isPos
                      ? 'border-2 border-[#F8FAFC]'
                      : 'border-2 border-dashed border-[#E2E8F0]'
                    : isPos
                      ? 'border border-[#333B4A]'
                      : 'border border-dashed border-[#475569]';

                return (
                  <button
                    key={pillar}
                    type="button"
                    onClick={() => setSelectedCell(cell)}
                    data-testid={`heatmap-cell-${row.id}-${pillar}`}
                    className={`h-9 rounded-md font-mono text-[11px] tabular-nums transition-transform active:scale-95 ${bgClass} ${borderClass}`}
                  >
                    {isPos ? '+' : ''}
                    {delta.toFixed(1)}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Selected Cell Inspector */}
        {selectedCell && (
          <div
            data-testid="heatmap-cell-detail"
            className="border-t border-[#252A34] bg-[#12151B] px-4 py-3 space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#F1F5F9] truncate">
                {selectedCell.rowLabel} → {PILLAR_INFO[selectedCell.pillar].label} (
                {heatmapLag === 0 ? 'Same Day' : 'Next Day +1'})
              </p>
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                aria-label="Close cell details"
                className="text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {selectedCell.result.status === 'ok' ? (
              <div className="font-mono text-[11px] tabular-nums text-[#CBD5E1] space-y-0.5">
                <p>
                  {selectedCell.result.delta >= 0 ? '▲ +' : '▼ '}
                  {selectedCell.result.delta.toFixed(2)} ·{' '}
                  <strong className="text-[#F8FAFC]">
                    {signalTierLabel(selectedCell.result.signalTier)}
                  </strong>{' '}
                  · {formatPVal(selectedCell.result.pValueApprox)} · d=
                  {selectedCell.result.cohensD.toFixed(2)}
                </p>
                <p className="text-[#94A3B8]">
                  Active/Present mean {selectedCell.result.meanA.toFixed(2)} (n=
                  {selectedCell.result.nA}) vs Other mean {selectedCell.result.meanB.toFixed(2)} (n=
                  {selectedCell.result.nB})
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#94A3B8]">{selectedCell.result.reason}</p>
            )}
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* C. SCATTER + OLS REGRESSION SANDBOX                               */}
      {/* ================================================================= */}
      <section
        aria-label="Scatter and OLS Regression Sandbox"
        data-testid="explorer-scatter-section"
        className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#252A34] space-y-2.5">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">Scatter &amp; OLS Regression</h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="block font-mono text-[10px] text-[#94A3B8]">X Axis</span>
              <select
                value={effectiveXVar}
                onChange={(e) => {
                  setXVar(e.target.value);
                  setSelectedDotDate(null);
                }}
                data-testid="scatter-x-select"
                className="w-full min-h-[36px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2 text-base sm:text-xs text-[#F1F5F9]"
              >
                {xAxisOptions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block font-mono text-[10px] text-[#94A3B8]">Y Axis</span>
              <select
                value={yVar}
                onChange={(e) => {
                  setYVar(e.target.value as RegressionVarId);
                  setSelectedDotDate(null);
                }}
                data-testid="scatter-y-select"
                className="w-full min-h-[36px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2 text-base sm:text-xs text-[#F1F5F9]"
              >
                {REGRESSION_VARS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="p-3 bg-[#0E1014]">
          {scatterData.pts.length < 6 ? (
            <p className="py-6 text-center text-xs text-[#94A3B8]">
              Need at least 6 paired days to plot OLS regression (currently {scatterData.pts.length}
              ).
            </p>
          ) : (() => {
            const scW = 360;
            const scH = 180;
            const padL = 32;
            const padR = 14;
            const padT = 14;
            const padB = 26;
            const innerW = scW - padL - padR;
            const innerH = scH - padT - padB;

            const xs = scatterData.pts.map((p) => p.x);
            const ys = scatterData.pts.map((p) => p.y);
            const minXRaw = Math.min(...xs);
            const maxXRaw = Math.max(...xs);
            const minYRaw = Math.min(...ys);
            const maxYRaw = Math.max(...ys);

            const spanX = Math.max(1, maxXRaw - minXRaw);
            const spanY = Math.max(1, maxYRaw - minYRaw);
            const xMin = minXRaw - spanX * 0.08;
            const xMax = maxXRaw + spanX * 0.08;
            const yMin = minYRaw - spanY * 0.1;
            const yMax = maxYRaw + spanY * 0.1;

            const toX = (v: number) => padL + ((v - xMin) / (xMax - xMin)) * innerW;
            const toY = (v: number) => padT + ((yMax - v) / (yMax - yMin)) * innerH;

            const ols = scatterData.ols;

            return (
              <svg
                viewBox={`0 0 ${scW} ${scH}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label="Scatter plot with OLS regression trendline"
                data-testid="scatter-svg"
              >
                {/* Plot frame */}
                <rect
                  x={padL}
                  y={padT}
                  width={innerW}
                  height={innerH}
                  fill="#0E1014"
                  stroke="#252A34"
                  strokeWidth="1"
                />

                {/* Mid horizontal & vertical reference hairlines */}
                <line
                  x1={padL}
                  x2={padL + innerW}
                  y1={padT + innerH / 2}
                  y2={padT + innerH / 2}
                  stroke="#1E232D"
                  strokeWidth="1"
                />
                <line
                  x1={padL + innerW / 2}
                  x2={padL + innerW / 2}
                  y1={padT}
                  y2={padT + innerH}
                  stroke="#1E232D"
                  strokeWidth="1"
                />

                {/* Dashed OLS Trendline */}
                {ols.status === 'ok' && (() => {
                  const y1 = Math.max(yMin, Math.min(yMax, ols.intercept + ols.slope * minXRaw));
                  const y2 = Math.max(yMin, Math.min(yMax, ols.intercept + ols.slope * maxXRaw));
                  return (
                    <line
                      x1={toX(minXRaw)}
                      y1={toY(y1)}
                      x2={toX(maxXRaw)}
                      y2={toY(y2)}
                      stroke="#F1F5F9"
                      strokeWidth="1.6"
                      strokeDasharray="6 4"
                    />
                  );
                })()}

                {/* Day dots with tiny deterministic micro-jitter so integer overlaps stay visible */}
                {scatterData.pts.map((pt) => {
                  const jx = deterministicJitter(pt.date, 11) * spanX * 0.025;
                  const jy = deterministicJitter(pt.date, 29) * spanY * 0.025;
                  const cx = Math.max(padL + 3, Math.min(padL + innerW - 3, toX(pt.x + jx)));
                  const cy = Math.max(padT + 3, Math.min(padT + innerH - 3, toY(pt.y + jy)));
                  const isSel = selectedDotDate === pt.date;
                  return (
                    <circle
                      key={pt.date}
                      cx={cx}
                      cy={cy}
                      r={isSel ? 4.8 : 3.2}
                      fill={isSel ? '#FFFFFF' : '#CBD5E1'}
                      stroke="#0E1014"
                      strokeWidth={isSel ? 1.5 : 0.8}
                      opacity={isSel ? 1 : 0.85}
                      className="cursor-pointer"
                      onClick={() => setSelectedDotDate(pt.date)}
                    />
                  );
                })}

                {/* Y axis ticks */}
                <text
                  x={padL - 5}
                  y={padT + 5}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {maxYRaw.toFixed(maxYRaw % 1 === 0 ? 0 : 1)}
                </text>
                <text
                  x={padL - 5}
                  y={padT + innerH}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {minYRaw.toFixed(minYRaw % 1 === 0 ? 0 : 1)}
                </text>

                {/* X axis ticks */}
                <text
                  x={padL}
                  y={scH - 7}
                  textAnchor="start"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {formatScatterXVal(minXRaw)}
                </text>
                <text
                  x={padL + innerW}
                  y={scH - 7}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {formatScatterXVal(maxXRaw)}
                </text>
              </svg>
            );
          })()}
        </div>

        {/* OLS Stats Bar */}
        <div
          data-testid="scatter-stats-bar"
          className="border-t border-[#252A34] bg-[#12151B] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums"
        >
          {scatterData.ols.status === 'ok' ? (
            <>
              <span className="text-[#F1F5F9] font-semibold">
                {scatterData.ols.r >= 0 ? '▲' : '▼'} r={scatterData.ols.r >= 0 ? '+' : ''}
                {scatterData.ols.r.toFixed(2)} · R²={scatterData.ols.rSquared.toFixed(2)}
              </span>
              <span className="text-[#94A3B8]">
                slope {scatterData.ols.slope >= 0 ? '+' : ''}
                {scatterData.ols.slope.toFixed(2)} · n={scatterData.ols.n}
              </span>
            </>
          ) : (
            <span className="text-[#94A3B8]">{scatterData.ols.reason}</span>
          )}
        </div>

        {selectedScatterPoint && (
          <div className="border-t border-[#252A34] bg-[#0E1014] px-4 py-2 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#CBD5E1]">
            <span>{formatTimelineDate(selectedScatterPoint.date, todayKey)}</span>
            <span>
              X={formatScatterXVal(selectedScatterPoint.x)} · Y=
              {selectedScatterPoint.y.toFixed(selectedScatterPoint.y % 1 === 0 ? 0 : 2)}
            </span>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* D. JOURNAL SIGNAL QUADRANT                                        */}
      {/* ================================================================= */}
      <section
        aria-label="Journal Signal Quadrant"
        data-testid="explorer-quadrant-section"
        className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#252A34]">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">Journal Signal Quadrant</h2>
          <span className="font-mono text-[10px] text-[#94A3B8]">Freq (days) vs Lift Δ</span>
        </div>

        <div className="p-3 bg-[#0E1014]">
          {allQuadrantSignals.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#94A3B8]">
              Signals plot here once themes appear across 3+ distinct logged days.
            </p>
          ) : (() => {
            const qW = 360;
            const qH = 190;
            const padL = 34;
            const padR = 16;
            const padT = 18;
            const padB = 26;
            const innerW = qW - padL - padR;
            const innerH = qH - padT - padB;

            const maxFreq = Math.max(5, ...allQuadrantSignals.map((s) => s.nPresent));
            const maxAbsDelta = Math.max(
              1.0,
              ...allQuadrantSignals.map((s) => Math.abs(s.delta))
            );
            const yBound = Math.ceil((maxAbsDelta + 0.15) * 2) / 2;

            const qX = (n: number) => padL + (n / (maxFreq + 1)) * innerW;
            const qY = (delta: number) =>
              padT + ((yBound - delta) / (2 * yBound)) * innerH;
            const zeroY = qY(0);

            return (
              <svg
                viewBox={`0 0 ${qW} ${qH}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label="Journal signal quadrant plotting frequency against vitality lift"
                data-testid="quadrant-svg"
              >
                <rect
                  x={padL}
                  y={padT}
                  width={innerW}
                  height={innerH}
                  fill="#0E1014"
                  stroke="#252A34"
                  strokeWidth="1"
                />

                {/* Dashed 0.0 baseline separating Energizers (above) and Drainers (below) */}
                <line
                  x1={padL}
                  x2={padL + innerW}
                  y1={zeroY}
                  y2={zeroY}
                  stroke="#64748B"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />

                {/* Quadrant corner labels */}
                <text
                  x={padL + 6}
                  y={padT + 11}
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  ▲ Energizers (+Δ)
                </text>
                <text
                  x={padL + 6}
                  y={padT + innerH - 5}
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  ▼ Drainers (−Δ)
                </text>

                {/* Y axis labels */}
                <text
                  x={padL - 5}
                  y={padT + 5}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  +{yBound.toFixed(1)}
                </text>
                <text
                  x={padL - 5}
                  y={zeroY + 3}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  0.0
                </text>
                <text
                  x={padL - 5}
                  y={padT + innerH}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  −{yBound.toFixed(1)}
                </text>

                {/* X axis labels */}
                <text
                  x={padL}
                  y={qH - 7}
                  textAnchor="start"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  0d
                </text>
                <text
                  x={padL + innerW}
                  y={qH - 7}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {maxFreq}d freq
                </text>

                {/* Signal Markers: ▲ filled for Energizers, ▼ hollow/outlined for Drainers */}
                {allQuadrantSignals.map((sig, idx) => {
                  const cx = qX(sig.nPresent);
                  const cy = qY(sig.delta);
                  const isPos = sig.delta >= 0;
                  const isSel = selectedQuadrantToken === sig.token;
                  const showLabel = isSel || idx < 3 || sig.token === 'not_sleep' || sig.token === 'well_rested';

                  return (
                    <g
                      key={sig.token}
                      className="cursor-pointer"
                      data-testid={`quadrant-dot-${sig.token}`}
                      onClick={() =>
                        setSelectedQuadrantToken((cur) => (cur === sig.token ? null : sig.token))
                      }
                    >
                      {isPos ? (
                        <polygon
                          points={`${cx},${cy - 5} ${cx + 4.6},${cy + 4} ${cx - 4.6},${cy + 4}`}
                          fill={isSel ? '#FFFFFF' : '#E2E8F0'}
                          stroke="#0E1014"
                          strokeWidth="1"
                        />
                      ) : (
                        <polygon
                          points={`${cx},${cy + 5} ${cx + 4.6},${cy - 4} ${cx - 4.6},${cy - 4}`}
                          fill={isSel ? '#FFFFFF' : '#0E1014'}
                          stroke={isSel ? '#FFFFFF' : '#CBD5E1'}
                          strokeWidth="1.6"
                        />
                      )}

                      {showLabel && (
                        <text
                          x={cx > qW - 95 ? cx - 7 : cx + 7}
                          y={cy + 3}
                          textAnchor={cx > qW - 95 ? 'end' : 'start'}
                          fill={isSel ? '#FFFFFF' : '#CBD5E1'}
                          fontSize="9"
                          fontFamily="ui-sans-serif, system-ui, sans-serif"
                          fontWeight={isSel ? '600' : '400'}
                        >
                          {sig.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            );
          })()}
        </div>

        {/* Inline Quadrant Evidence Drawer */}
        {selectedQuadrantSignal && (
          <div
            data-testid="quadrant-evidence-drawer"
            className="border-t border-[#333B4A] bg-[#0E1014] p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#F1F5F9]">
                  {selectedQuadrantSignal.label}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                  {selectedQuadrantSignal.delta >= 0 ? '▲ +' : '▼ '}
                  {selectedQuadrantSignal.delta.toFixed(2)} overall ·{' '}
                  {selectedQuadrantSignal.nPresent} matching days ·{' '}
                  {signalTierLabel(selectedQuadrantSignal.signalTier)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedQuadrantToken(null)}
                aria-label="Close quadrant evidence"
                className="text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-48 overflow-y-auto divide-y divide-[#252A34] rounded-lg border border-[#252A34] bg-[#161920]">
              {selectedQuadrantSignal.evidence.slice(0, 6).map((item) => (
                <div key={item.date} className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                    <span className="text-[#E2E8F0]">
                      {formatTimelineDate(item.date, todayKey)}
                    </span>
                    <span className="text-[#94A3B8]">
                      P {item.physical ?? '–'} · M {item.mental ?? '–'} · S {item.spiritual ?? '–'}
                    </span>
                  </div>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    <HighlightedMiniSnippet snippet={item.snippet} terms={item.matchedTerms} />
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
