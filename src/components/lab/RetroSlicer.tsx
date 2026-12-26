import { useMemo, useState } from 'react';
import {
  extractTrackerNumericSeries,
  findOptimalThreshold,
  quantiles,
  runRetrospectiveSlice,
  type QuantileSummary,
  type RetroLagDays,
  type RetroOutcomeType,
  type RetroSliceType,
  type SignalTier,
  type SliceDayPoint,
  type TargetMetric,
} from '../../engine/analytics';
import { formatSignalLabel, type TextMiningResult } from '../../engine/textMiner';
import { formatMinutesToHHMM } from '../../engine/vitality';
import type { DailyLog, Habit, JournalEntry } from '../../types/models';
import { compareDateKeys, formatTimelineDate } from '../../utils/dates';

interface RetroSlicerProps {
  todayKey: string;
  allLogs: DailyLog[];
  allJournals: JournalEntry[];
  habits: Habit[];
  minedSignals: TextMiningResult;
}

const SLICE_TYPE_OPTIONS: ReadonlyArray<{ id: RetroSliceType; label: string }> = [
  { id: 'habit', label: 'Habit' },
  { id: 'tag_or_signal', label: 'Signal / Tag' },
  { id: 'keyword', label: 'Keyword' },
  { id: 'calendar', label: 'Weekday / End' },
  { id: 'period', label: 'Date Split' },
];

const OUTCOME_OPTIONS: ReadonlyArray<{ id: RetroOutcomeType; label: string }> = [
  { id: 'physical', label: 'Physical (P)' },
  { id: 'mental', label: 'Mental (M)' },
  { id: 'spiritual', label: 'Spiritual (S)' },
  { id: 'overall', label: 'Overall Vitality' },
  { id: 'withinDayShift', label: 'Within-Day Shift (PM − AM)' },
  { id: 'nextDayAmBaseline', label: 'Next-Day AM Baseline (t+1)' },
  { id: 'unstickWins', label: 'Unstick Wins' },
];

const LAG_OPTIONS: ReadonlyArray<{ id: RetroLagDays; label: string }> = [
  { id: 0, label: 'Same Day' },
  { id: 1, label: 'Next Day +1' },
  { id: 3, label: '3-Day Fwd Avg' },
];

function signalTierLabel(tier: SignalTier): string {
  if (tier === 'clear_signal') return 'Clear Signal';
  if (tier === 'early_pattern') return 'Early Pattern';
  return 'Near Flat';
}

function deterministicJitter(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967296 - 0.5) * 2;
}

function StripPlotSvg({
  pointsA,
  pointsB,
  quantilesA,
  quantilesB,
  labelA,
  labelB,
  outcome,
}: {
  pointsA: SliceDayPoint[];
  pointsB: SliceDayPoint[];
  quantilesA: QuantileSummary | null;
  quantilesB: QuantileSummary | null;
  labelA: string;
  labelB: string;
  outcome: RetroOutcomeType;
}) {
  const allVals = [...pointsA.map((p) => p.value), ...pointsB.map((p) => p.value)];
  const isShift = outcome === 'withinDayShift';
  const isUnstick = outcome === 'unstickWins';
  const minDomain = isShift ? -4 : isUnstick ? 0 : 1;
  const maxDomain = isShift ? 4 : isUnstick ? Math.max(2, ...allVals, 1) : 5;

  const w = 360;
  const h = 148;
  const padL = 16;
  const padR = 16;
  const innerW = w - padL - padR;

  const toX = (v: number) =>
    padL + ((Math.max(minDomain, Math.min(maxDomain, v)) - minDomain) / Math.max(0.01, maxDomain - minDomain)) * innerW;

  const trackAY = 46;
  const trackBY = 102;
  const ticks = isShift
    ? [-4, -2, 0, 2, 4]
    : isUnstick
      ? [0, Math.ceil(maxDomain / 2), maxDomain]
      : [1, 2, 3, 4, 5];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Monochrome distribution strip plot comparing Group A and Group B"
      data-testid="slice-strip-plot-svg"
    >
      {/* Vertical scale grid lines */}
      {ticks.map((t) => {
        const x = toX(t);
        const isZeroAnchor = isShift && t === 0;
        return (
          <g key={t}>
            <line
              x1={x}
              x2={x}
              y1={16}
              y2={126}
              stroke={isZeroAnchor ? '#475569' : '#1E232D'}
              strokeWidth={isZeroAnchor ? '1.3' : '1'}
              strokeDasharray={isZeroAnchor ? undefined : '2 3'}
            />
            <text
              x={x}
              y={140}
              textAnchor="middle"
              fill={isZeroAnchor ? '#E2E8F0' : '#94A3B8'}
              fontSize="9"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {isShift && t > 0 ? `+${t}` : t}
            </text>
          </g>
        );
      })}

      {/* Track A label */}
      <text
        x={padL}
        y={21}
        fill="#F1F5F9"
        fontSize="10"
        fontWeight="600"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        A · {labelA.length > 32 ? `${labelA.slice(0, 31)}…` : labelA} (n={pointsA.length})
      </text>
      {quantilesA && (
        <text
          x={w - padR}
          y={21}
          textAnchor="end"
          fill="#CBD5E1"
          fontSize="9"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          med {quantilesA.median.toFixed(1)} · IQR {quantilesA.iqr.toFixed(1)}
        </text>
      )}

      {/* Track A baseline + IQR box + Median bar + filled circle dots */}
      <line x1={padL} x2={w - padR} y1={trackAY} y2={trackAY} stroke="#252A34" strokeWidth="1" />
      {quantilesA && (
        <>
          <line
            x1={toX(quantilesA.min)}
            x2={toX(quantilesA.max)}
            y1={trackAY}
            y2={trackAY}
            stroke="#64748B"
            strokeWidth="1.4"
          />
          <rect
            x={toX(quantilesA.q1)}
            y={trackAY - 13}
            width={Math.max(3, toX(quantilesA.q3) - toX(quantilesA.q1))}
            height={26}
            rx="3"
            fill="#1F2633"
            stroke="#F1F5F9"
            strokeWidth="1.4"
          />
          <line
            x1={toX(quantilesA.median)}
            x2={toX(quantilesA.median)}
            y1={trackAY - 16}
            y2={trackAY + 16}
            stroke="#FFFFFF"
            strokeWidth="2.6"
          />
        </>
      )}
      {pointsA.map((pt) => (
        <circle
          key={`a-${pt.date}`}
          cx={toX(pt.value)}
          cy={trackAY + deterministicJitter(pt.date) * 8}
          r={2.8}
          fill="#F8FAFC"
          stroke="#0E1014"
          strokeWidth="0.7"
          opacity="0.9"
        />
      ))}

      {/* Track B label */}
      <text
        x={padL}
        y={77}
        fill="#CBD5E1"
        fontSize="10"
        fontWeight="500"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        B · {labelB.length > 32 ? `${labelB.slice(0, 31)}…` : labelB} (n={pointsB.length})
      </text>
      {quantilesB && (
        <text
          x={w - padR}
          y={77}
          textAnchor="end"
          fill="#94A3B8"
          fontSize="9"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          med {quantilesB.median.toFixed(1)} · IQR {quantilesB.iqr.toFixed(1)}
        </text>
      )}

      {/* Track B baseline + dashed IQR box + Median bar + hollow square dots */}
      <line x1={padL} x2={w - padR} y1={trackBY} y2={trackBY} stroke="#252A34" strokeWidth="1" />
      {quantilesB && (
        <>
          <line
            x1={toX(quantilesB.min)}
            x2={toX(quantilesB.max)}
            y1={trackBY}
            y2={trackBY}
            stroke="#475569"
            strokeWidth="1.4"
            strokeDasharray="3 2"
          />
          <rect
            x={toX(quantilesB.q1)}
            y={trackBY - 13}
            width={Math.max(3, toX(quantilesB.q3) - toX(quantilesB.q1))}
            height={26}
            rx="3"
            fill="#12151B"
            stroke="#94A3B8"
            strokeWidth="1.4"
            strokeDasharray="4 2"
          />
          <line
            x1={toX(quantilesB.median)}
            x2={toX(quantilesB.median)}
            y1={trackBY - 16}
            y2={trackBY + 16}
            stroke="#E2E8F0"
            strokeWidth="2.4"
          />
        </>
      )}
      {pointsB.map((pt) => {
        const cx = toX(pt.value);
        const cy = trackBY + deterministicJitter(pt.date) * 8;
        return (
          <rect
            key={`b-${pt.date}`}
            x={cx - 2.5}
            y={cy - 2.5}
            width={5}
            height={5}
            fill="#0E1014"
            stroke="#CBD5E1"
            strokeWidth="1.2"
          />
        );
      })}
    </svg>
  );
}

export function RetroSlicer({
  todayKey,
  allLogs,
  allJournals,
  habits,
  minedSignals,
}: RetroSlicerProps) {
  const activeHabits = useMemo(() => habits.filter((h) => h.active), [habits]);

  const signalOptions = useMemo(() => {
    const merged = [...minedSignals.energizers, ...minedSignals.drainers];
    if (merged.length > 0) {
      return merged.map((s) => ({ token: s.token, label: s.label }));
    }
    const defaults = ['not_sleep', 'well_rested', 'grounding', 'deep_work', 'stress', 'outside'];
    return defaults.map((token) => ({ token, label: formatSignalLabel(token) }));
  }, [minedSignals]);

  const midpointDate = useMemo(() => {
    const sorted = [...allLogs].sort((a, b) => compareDateKeys(a.date, b.date));
    if (sorted.length === 0) return todayKey;
    return sorted[Math.floor(sorted.length / 2)].date;
  }, [allLogs, todayKey]);

  const [sliceType, setSliceType] = useState<RetroSliceType>('habit');
  const [habitId, setHabitId] = useState<string>(() => activeHabits[0]?.id ?? '');
  const [customCutoffByHabit, setCustomCutoffByHabit] = useState<Record<string, string>>({});
  const [signalToken, setSignalToken] = useState<string>(() => signalOptions[0]?.token ?? 'not_sleep');
  const [keyword, setKeyword] = useState<string>('sleep');
  const [splitDate, setSplitDate] = useState<string>('');
  const [outcome, setOutcome] = useState<RetroOutcomeType>('mental');
  const [lagDays, setLagDays] = useState<RetroLagDays>(1);
  const [evidenceTab, setEvidenceTab] = useState<'A' | 'B'>('A');

  const effectiveHabitId =
    activeHabits.some((h) => h.id === habitId) ? habitId : activeHabits[0]?.id ?? '';
  const selectedHabit = activeHabits.find((h) => h.id === effectiveHabitId) ?? null;
  const isTypedTracker =
    selectedHabit !== null &&
    (selectedHabit.inputType === 'number' || selectedHabit.inputType === 'time');

  const autoTrackerCutoff = useMemo(() => {
    if (!selectedHabit || !isTypedTracker) return null;
    const metric: TargetMetric =
      outcome === 'physical' || outcome === 'mental' || outcome === 'spiritual' || outcome === 'overall'
        ? outcome
        : 'overall';
    const lag01: 0 | 1 = lagDays === 0 ? 0 : 1;
    const discovered = findOptimalThreshold(allLogs, selectedHabit, metric, lag01);
    if (discovered) {
      return { value: String(discovered.thresholdRaw), source: 'auto' as const };
    }
    if (selectedHabit.targetValue !== undefined && selectedHabit.targetValue !== '') {
      return { value: String(selectedHabit.targetValue), source: 'target' as const };
    }
    const { points } = extractTrackerNumericSeries(allLogs, selectedHabit);
    const q = quantiles(points.map((p) => p.x));
    if (!q) return null;
    return {
      value:
        selectedHabit.inputType === 'time'
          ? formatMinutesToHHMM(q.median)
          : String(q.median),
      source: 'median' as const,
    };
  }, [allLogs, selectedHabit, isTypedTracker, outcome, lagDays]);

  const effectiveCutoffStr =
    isTypedTracker && selectedHabit
      ? customCutoffByHabit[selectedHabit.id] ?? autoTrackerCutoff?.value ?? ''
      : '';

  const effectiveSignalToken =
    signalOptions.some((s) => s.token === signalToken)
      ? signalToken
      : signalOptions[0]?.token ?? 'not_sleep';
  const effectiveSplitDate = splitDate || midpointDate;

  const result = useMemo(
    () =>
      runRetrospectiveSlice(allLogs, allJournals, habits, {
        sliceType,
        habitId: effectiveHabitId,
        trackerCutoff: isTypedTracker && effectiveCutoffStr ? effectiveCutoffStr : undefined,
        signalToken: effectiveSignalToken,
        keyword,
        splitDate: effectiveSplitDate,
        outcome,
        lagDays,
      }),
    [
      allLogs,
      allJournals,
      habits,
      sliceType,
      effectiveHabitId,
      isTypedTracker,
      effectiveCutoffStr,
      effectiveSignalToken,
      keyword,
      effectiveSplitDate,
      outcome,
      lagDays,
    ]
  );

  const activeEvidencePoints = evidenceTab === 'A' ? result.pointsA : result.pointsB;

  return (
    <div className="space-y-4" data-testid="lab-slice-workspace">
      {/* Control Card */}
      <section
        aria-label="Retrospective slice builder"
        className="rounded-xl border border-[#252A34] bg-[#161920] p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">Retrospective Past-Data Slicer</h2>
          <span className="font-mono text-[10px] text-[#94A3B8]">Calendar-Safe Welch</span>
        </div>

        {/* Slice By selector */}
        <div className="space-y-1.5">
          <span className="block font-mono text-[10px] text-[#94A3B8]">Slice By</span>
          <div className="flex flex-wrap gap-1.5">
            {SLICE_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSliceType(opt.id)}
                aria-pressed={sliceType === opt.id}
                data-testid={`slice-type-${opt.id}`}
                className={`min-h-[30px] rounded-md border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  sliceType === opt.id
                    ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014] font-semibold'
                    : 'border-[#2D3340] bg-[#0E1014] text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Contextual Slice Parameter */}
        {sliceType === 'habit' && (
          <div className="space-y-2.5">
            <label className="block space-y-1">
              <span className="block font-mono text-[10px] text-[#94A3B8]">Habit or Tracker</span>
              <select
                value={effectiveHabitId}
                onChange={(e) => setHabitId(e.target.value)}
                data-testid="slice-habit-select"
                className="w-full min-h-[38px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 text-base sm:text-xs text-[#F1F5F9]"
              >
                {activeHabits.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                    {h.inputType === 'number'
                      ? h.unit
                        ? ` (${h.unit})`
                        : ' (Number)'
                      : h.inputType === 'time'
                        ? ' (Time)'
                        : ''}
                  </option>
                ))}
              </select>
            </label>

            {isTypedTracker && selectedHabit && (
              <label className="block space-y-1">
                <span className="flex items-center justify-between font-mono text-[10px] text-[#94A3B8]">
                  <span>
                    Cutoff ({selectedHabit.inputType === 'time' ? 'Before vs At/After' : 'Below vs ≥'})
                  </span>
                  {autoTrackerCutoff && !customCutoffByHabit[selectedHabit.id] && (
                    <span className="text-[#CBD5E1]">
                      {autoTrackerCutoff.source === 'auto'
                        ? 'Auto-discovered'
                        : autoTrackerCutoff.source === 'target'
                          ? 'Target'
                          : 'Median'}
                    </span>
                  )}
                </span>
                <input
                  type={selectedHabit.inputType === 'time' ? 'time' : 'number'}
                  inputMode={selectedHabit.inputType === 'number' ? 'decimal' : undefined}
                  step={selectedHabit.inputType === 'number' ? '0.5' : undefined}
                  value={effectiveCutoffStr}
                  onChange={(e) =>
                    setCustomCutoffByHabit((prev) => ({
                      ...prev,
                      [selectedHabit.id]: e.target.value,
                    }))
                  }
                  data-testid="slice-tracker-cutoff-input"
                  className="w-full min-h-[38px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 font-mono text-base sm:text-xs text-[#F1F5F9]"
                />
              </label>
            )}
          </div>
        )}

        {sliceType === 'tag_or_signal' && (
          <label className="block space-y-1">
            <span className="block font-mono text-[10px] text-[#94A3B8]">Signal or Context Tag</span>
            <select
              value={effectiveSignalToken}
              onChange={(e) => setSignalToken(e.target.value)}
              data-testid="slice-signal-select"
              className="w-full min-h-[38px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 text-base sm:text-xs text-[#F1F5F9]"
            >
              {signalOptions.map((opt) => (
                <option key={opt.token} value={opt.token}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {sliceType === 'keyword' && (
          <label className="block space-y-1">
            <span className="block font-mono text-[10px] text-[#94A3B8]">
              Journal / Tag Keyword
            </span>
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="e.g. walk, deep work, brain fog"
              data-testid="slice-keyword-input"
              className="w-full min-h-[38px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 text-base sm:text-xs text-[#F1F5F9] placeholder:text-[#64748B]"
            />
          </label>
        )}

        {sliceType === 'period' && (
          <label className="block space-y-1">
            <span className="block font-mono text-[10px] text-[#94A3B8]">
              Split Date (Recent ≥ Date vs Earlier)
            </span>
            <input
              type="date"
              value={effectiveSplitDate}
              onChange={(e) => setSplitDate(e.target.value)}
              data-testid="slice-date-input"
              className="w-full min-h-[36px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 font-mono text-xs text-[#F1F5F9]"
            />
          </label>
        )}

        {/* Outcome + Window / Lag */}
        <div className="grid grid-cols-1 gap-3 pt-1 border-t border-[#252A34]">
          <label className="block space-y-1">
            <span className="block font-mono text-[10px] text-[#94A3B8]">Outcome Metric</span>
            <select
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as RetroOutcomeType)}
              data-testid="slice-outcome-select"
              className="w-full min-h-[36px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 text-xs text-[#F1F5F9]"
            >
              {OUTCOME_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <span className="block font-mono text-[10px] text-[#94A3B8]">Window / Lag</span>
            <div
              role="group"
              aria-label="Retrospective lag window"
              className="grid grid-cols-3 gap-1 rounded-lg border border-[#252A34] bg-[#0E1014] p-1"
            >
              {LAG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLagDays(opt.id)}
                  aria-pressed={lagDays === opt.id}
                  data-testid={`slice-lag-${opt.id}`}
                  className={`min-h-[30px] rounded-md px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    lagDays === opt.id
                      ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Live Results Card */}
      <section
        aria-label="Slice comparison results"
        data-testid="slice-results-section"
        className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#252A34]">
          <h3 className="text-xs font-semibold text-[#F1F5F9]">Distribution &amp; Welch Test</h3>
          {result.stats.status === 'ok' && (
            <span
              data-testid="slice-signal-badge"
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                result.stats.signalTier === 'clear_signal'
                  ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                  : 'border-[#333B4A] bg-[#0E1014] text-[#CBD5E1]'
              }`}
            >
              {signalTierLabel(result.stats.signalTier)}
            </span>
          )}
        </div>

        {/* Monochrome Strip Plot SVG */}
        <div className="p-3 bg-[#0E1014] border-b border-[#252A34]">
          {result.pointsA.length === 0 && result.pointsB.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#94A3B8]">
              No matching days for this slice yet.
            </p>
          ) : (
            <StripPlotSvg
              pointsA={result.pointsA}
              pointsB={result.pointsB}
              quantilesA={result.quantilesA}
              quantilesB={result.quantilesB}
              labelA={result.groupALabel}
              labelB={result.groupBLabel}
              outcome={outcome}
            />
          )}
        </div>

        {/* Headline Stats Grid */}
        {result.stats.status === 'ok' ? (
          <div
            data-testid="slice-stats-grid"
            className="grid grid-cols-2 divide-x divide-y divide-[#252A34] border-b border-[#252A34] font-mono tabular-nums"
          >
            <div className="p-3">
              <p className="text-[10px] text-[#94A3B8]">Δ Mean (A − B)</p>
              <p className="mt-1 text-base font-semibold text-[#F8FAFC]">
                {result.stats.delta >= 0 ? '▲ +' : '▼ '}
                {result.stats.delta.toFixed(2)}
              </p>
              <p className="text-[10px] text-[#94A3B8]">
                {result.stats.meanA.toFixed(2)} vs {result.stats.meanB.toFixed(2)}
              </p>
            </div>

            <div className="p-3">
              <p className="text-[10px] text-[#94A3B8]">Cohen&apos;s d</p>
              <p className="mt-1 text-base font-semibold text-[#F8FAFC]">
                {result.stats.cohensD >= 0 ? '+' : ''}
                {result.stats.cohensD.toFixed(2)}
              </p>
              <p className="text-[10px] text-[#94A3B8]">
                SD {result.stats.sdA.toFixed(2)} / {result.stats.sdB.toFixed(2)}
              </p>
            </div>

            <div className="p-3">
              <p className="text-[10px] text-[#94A3B8]">Welch t / p-val</p>
              <p className="mt-1 text-sm font-semibold text-[#F8FAFC]">
                t={result.stats.tStat.toFixed(2)} ·{' '}
                {result.stats.pValueApprox < 0.001
                  ? 'p<0.001'
                  : `p=${result.stats.pValueApprox.toFixed(3)}`}
              </p>
              <p className="text-[10px] text-[#94A3B8]">df={result.stats.df.toFixed(1)}</p>
            </div>

            <div className="p-3">
              <p className="text-[10px] text-[#94A3B8]">Sample Contrast</p>
              <p className="mt-1 text-sm font-semibold text-[#F8FAFC]">
                nA={result.stats.nA} vs nB={result.stats.nB}
              </p>
              <p className="text-[10px] text-[#94A3B8]">{signalTierLabel(result.stats.signalTier)}</p>
            </div>
          </div>
        ) : (
          <div
            data-testid="slice-stats-guard"
            className="border-b border-[#252A34] bg-[#12151B] px-4 py-3 text-xs text-[#94A3B8]"
          >
            {result.stats.reason}
          </div>
        )}

        {/* Drill-Through Evidence Tabs */}
        <div className="p-3 space-y-2.5 bg-[#12151B]">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#252A34] bg-[#0E1014] p-1">
            <button
              type="button"
              onClick={() => setEvidenceTab('A')}
              aria-pressed={evidenceTab === 'A'}
              data-testid="slice-evidence-tab-a"
              className={`min-h-[30px] rounded-md px-2 font-mono text-[11px] tabular-nums transition-colors truncate ${
                evidenceTab === 'A'
                  ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Group A Days ({result.pointsA.length})
            </button>
            <button
              type="button"
              onClick={() => setEvidenceTab('B')}
              aria-pressed={evidenceTab === 'B'}
              data-testid="slice-evidence-tab-b"
              className={`min-h-[30px] rounded-md px-2 font-mono text-[11px] tabular-nums transition-colors truncate ${
                evidenceTab === 'B'
                  ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Group B Days ({result.pointsB.length})
            </button>
          </div>

          <div
            data-testid="slice-evidence-list"
            className="max-h-56 overflow-y-auto divide-y divide-[#252A34] rounded-lg border border-[#252A34] bg-[#0E1014]"
          >
            {activeEvidencePoints.length === 0 ? (
              <p className="p-3 text-xs text-[#64748B]">No matching days in this group.</p>
            ) : (
              activeEvidencePoints.map((pt) => (
                <div key={`${evidenceTab}-${pt.date}`} className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                    <span className="text-[#E2E8F0] font-medium">
                      {formatTimelineDate(pt.date, todayKey)}
                    </span>
                    <span className="text-[#F8FAFC] font-semibold">
                      {outcome === 'unstickWins'
                        ? `${pt.value} wins`
                        : outcome === 'withinDayShift'
                          ? `${pt.value > 0 ? '+' : ''}${pt.value.toFixed(pt.value % 1 === 0 ? 0 : 2)} shift`
                          : outcome === 'nextDayAmBaseline'
                            ? `AM ${pt.value.toFixed(pt.value % 1 === 0 ? 0 : 2)}`
                            : `val ${pt.value.toFixed(pt.value % 1 === 0 ? 0 : 2)}`}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-snug">{pt.snippet}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
