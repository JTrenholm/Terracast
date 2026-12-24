import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Compass,
  FlaskConical,
  Moon,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getLogMetricScore,
  type HabitROIRecord,
  type TargetMetric,
} from '../../engine/analytics';
import {
  getWeekdayPeakDip,
  type ActionPlaybookResult,
  type DayOfWeekRhythmResult,
  type PlaybookAction,
  type PlaybookCategory,
} from '../../engine/insights';
import { buildUnifiedJournalText } from '../../engine/textMiner';
import { hasJournalContent, isValidPillarScore } from '../../engine/vitality';
import type { DailyLog, Habit, JournalEntry } from '../../types/models';
import {
  addCalendarDays,
  compareDateKeys,
  formatTimelineDate,
  parseLocalDateKey,
} from '../../utils/dates';
import { PILLAR_INFO } from '../PillarBadge';

// ---------------------------------------------------------------------------
// VISUAL 1 — 28-Day Vitality & Consistency Grid (Default Lab Brief + Explorer)
// ---------------------------------------------------------------------------

interface VitalityConsistencyGridProps {
  todayKey: string;
  logsByDate: Map<string, DailyLog>;
  journalsByDate: Map<string, JournalEntry>;
  habits: readonly Habit[];
}

interface GridTile {
  date: string;
  dayNum: number;
  isFuture: boolean;
  isToday: boolean;
  overall: number | null;
  tier: 'future' | 'empty' | 'low' | 'steady' | 'high';
  hasJournal: boolean;
  hasUnstick: boolean;
  log: DailyLog | undefined;
  journal: JournalEntry | undefined;
}

const WEEKDAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export function VitalityConsistencyGrid({
  todayKey,
  logsByDate,
  journalsByDate,
  habits,
}: VitalityConsistencyGridProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const activeHabits = useMemo(() => habits.filter((h) => h.active), [habits]);

  const { tiles, loggedCount, highCount, journalCount, eligibleCount } = useMemo(() => {
    const todayDateObj = parseLocalDateKey(todayKey);
    const todayDow = todayDateObj.getDay(); // 0=Sun, 1=Mon..6=Sat
    const daysSinceMonday = (todayDow + 6) % 7;
    // 4-week calendar matrix aligned Monday -> Sunday with today inside Row 4
    const startMonday = addCalendarDays(todayKey, -(daysSinceMonday + 21));

    const out: GridTile[] = [];
    let logged = 0;
    let high = 0;
    let journals = 0;
    let eligible = 0;

    for (let i = 0; i < 28; i += 1) {
      const date = addCalendarDays(startMonday, i);
      const isFuture = compareDateKeys(date, todayKey) > 0;
      const isToday = date === todayKey;
      const dObj = parseLocalDateKey(date);
      const log = !isFuture ? logsByDate.get(date) : undefined;
      const journal = !isFuture ? journalsByDate.get(date) : undefined;
      const overall = log ? getLogMetricScore(log, 'overall') : null;
      const hasJournal = Boolean(journal && hasJournalContent(journal));
      const hasUnstick = Boolean(log && Number.isFinite(log.unstickWins) && log.unstickWins > 0);

      if (!isFuture) {
        eligible += 1;
        if (overall !== null) {
          logged += 1;
          if (overall >= 3.8) high += 1;
        }
        if (hasJournal) journals += 1;
      }

      let tier: GridTile['tier'] = 'empty';
      if (isFuture) {
        tier = 'future';
      } else if (overall === null) {
        tier = 'empty';
      } else if (overall < 2.5) {
        tier = 'low';
      } else if (overall < 3.8) {
        tier = 'steady';
      } else {
        tier = 'high';
      }

      out.push({
        date,
        dayNum: dObj.getDate(),
        isFuture,
        isToday,
        overall,
        tier,
        hasJournal,
        hasUnstick,
        log,
        journal,
      });
    }

    return {
      tiles: out,
      loggedCount: logged,
      highCount: high,
      journalCount: journals,
      eligibleCount: eligible,
    };
  }, [todayKey, logsByDate, journalsByDate]);

  const selectedTile = useMemo(
    () => (selectedDate ? tiles.find((t) => t.date === selectedDate && !t.isFuture) ?? null : null),
    [selectedDate, tiles]
  );

  const takeaway = useMemo(() => {
    if (loggedCount === 0) {
      return 'No check-ins in the last 4 weeks yet — tap any day after logging to inspect.';
    }
    const pct = Math.round((loggedCount / Math.max(1, eligibleCount)) * 100);
    return `${loggedCount}/${eligibleCount} days logged (${pct}%) · ${highCount} high-vitality · ${journalCount} journaled`;
  }, [loggedCount, eligibleCount, highCount, journalCount]);

  return (
    <section
      aria-label="28-Day Vitality and Consistency Grid"
      data-testid="vitality-consistency-grid"
      className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#252A34] space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">28-Day Vitality &amp; Consistency</h2>
          <span className="font-mono text-[10px] text-[#94A3B8] whitespace-nowrap shrink-0">
            Tap day to inspect
          </span>
        </div>
        <p className="text-[11px] text-[#CBD5E1] font-mono tabular-nums">{takeaway}</p>
      </div>

      <div className="p-3.5 bg-[#0E1014] space-y-2.5">
        {/* Mon..Sun Column Headers */}
        <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[10px] text-[#94A3B8]">
          {WEEKDAY_HEADERS.map((lbl, idx) => (
            <span key={`${lbl}-${idx}`}>{lbl}</span>
          ))}
        </div>

        {/* 4x7 Calendar Tile Matrix */}
        <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label="Last 4 weeks vitality matrix">
          {tiles.map((tile) => {
            const isSelected = selectedTile?.date === tile.date;

            let tileStyle =
              'border border-dashed border-[#333B4A] bg-[#0E1014] text-[#64748B] hover:border-[#94A3B8]';
            let dotColor = 'bg-[#CBD5E1]';
            let tickColor = 'bg-[#CBD5E1]';

            if (tile.tier === 'future') {
              tileStyle = 'border border-[#1A1F28] bg-[#0B0D11] text-[#334155] opacity-40 cursor-default';
            } else if (tile.tier === 'low') {
              tileStyle =
                'border border-[#475569] bg-[#252A34] text-[#E2E8F0] hover:border-[#CBD5E1]';
              dotColor = 'bg-[#F1F5F9]';
              tickColor = 'bg-[#F1F5F9]';
            } else if (tile.tier === 'steady') {
              tileStyle =
                'border border-[#CBD5E1] bg-[#788394] text-[#0E1014] font-semibold hover:border-[#FFFFFF]';
              dotColor = 'bg-[#0E1014]';
              tickColor = 'bg-[#0E1014]';
            } else if (tile.tier === 'high') {
              tileStyle =
                'border border-[#FFFFFF] bg-[#F1F5F9] text-[#0E1014] font-bold hover:bg-white';
              dotColor = 'bg-[#0E1014]';
              tickColor = 'bg-[#0E1014]';
            }

            const focusRing = isSelected
              ? 'ring-2 ring-[#FFFFFF] ring-offset-1 ring-offset-[#0E1014]'
              : tile.isToday
                ? 'ring-1 ring-[#CBD5E1] ring-offset-1 ring-offset-[#0E1014]'
                : '';

            return (
              <button
                key={tile.date}
                type="button"
                disabled={tile.isFuture}
                aria-pressed={isSelected}
                aria-label={`${tile.date}${tile.overall !== null ? `, overall ${tile.overall.toFixed(1)}` : ', unlogged'}${tile.hasJournal ? ', has journal' : ''}${tile.hasUnstick ? ', inertia broken' : ''}`}
                data-testid={`consistency-tile-${tile.date}`}
                onClick={() =>
                  !tile.isFuture &&
                  setSelectedDate((cur) => (cur === tile.date ? null : tile.date))
                }
                className={`relative flex h-10 flex-col items-center justify-center rounded-lg font-mono text-[11px] tabular-nums transition-transform active:scale-95 ${tileStyle} ${focusRing}`}
              >
                <span className="leading-none">{tile.dayNum}</span>
                {tile.overall !== null && (
                  <span className="mt-0.5 text-[8.5px] leading-none opacity-80">
                    {tile.overall.toFixed(1)}
                  </span>
                )}

                {/* Top-right dot: Journal entry present */}
                {tile.hasJournal && (
                  <span
                    aria-hidden="true"
                    title="Journal entry"
                    className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${dotColor}`}
                  />
                )}

                {/* Bottom-left crisp tick: Inertia Broken win */}
                {tile.hasUnstick && (
                  <span
                    aria-hidden="true"
                    title="Inertia broken win"
                    className={`absolute bottom-1 left-1 h-[4px] w-[2px] -rotate-45 rounded-full ${tickColor}`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Crisp Monochrome 4-Step Luminance & Indicator Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#1E232D] font-mono text-[10px] text-[#94A3B8]">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-[#475569] bg-[#0E1014]" />
              Empty
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-[#475569] bg-[#252A34]" />
              Low
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-[#CBD5E1] bg-[#788394]" />
              Steady
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-[#FFFFFF] bg-[#F1F5F9]" />
              High
            </span>
          </div>

          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span>• Journal</span>
            <span>/ Unstick</span>
          </div>
        </div>
      </div>

      {/* Expandable Inline Day Snapshot Strip */}
      {selectedTile && (() => {
        const log = selectedTile.log;
        const p = log && isValidPillarScore(log.physical) ? log.physical : null;
        const m = log && isValidPillarScore(log.mental) ? log.mental : null;
        const s = log && isValidPillarScore(log.spiritual) ? log.spiritual : null;
        const doneHabits = log
          ? activeHabits
              .filter((h) => log.completedHabitIds.includes(h.id))
              .map((h) => h.label)
          : [];
        const snippet = buildUnifiedJournalText(selectedTile.journal);

        return (
          <div
            data-testid="consistency-day-snapshot"
            className="border-t border-[#333B4A] bg-[#12151B] px-4 py-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums min-w-0">
                <span className="font-semibold text-[#F1F5F9] whitespace-nowrap">
                  {formatTimelineDate(selectedTile.date, todayKey)}
                </span>
                <span className="text-[#CBD5E1] truncate">
                  · P {p ?? '–'} · M {m ?? '–'} · S {s ?? '–'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                aria-label="Close day snapshot"
                className="flex h-6 w-6 items-center justify-center rounded border border-[#2D3340] text-[#94A3B8] hover:border-[#F1F5F9] hover:text-[#F1F5F9] shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className="font-mono text-[10.5px] text-[#94A3B8]">
              Habits ({doneHabits.length}/{activeHabits.length}):{' '}
              <span className="text-[#CBD5E1]">
                {doneHabits.length > 0 ? doneHabits.join(', ') : 'None logged'}
              </span>
              {selectedTile.hasUnstick && (
                <span className="text-[#F1F5F9]"> · Inertia broken ({log?.unstickWins})</span>
              )}
            </p>

            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              {snippet
                ? snippet.length > 150
                  ? `${snippet.slice(0, 147).trim()}…`
                  : snippet
                : log
                  ? 'No journal note on this day.'
                  : 'Unlogged rest or gap day.'}
            </p>
          </div>
        );
      })()}
    </section>
  );
}

// ---------------------------------------------------------------------------
// VISUAL 2 — Habit Impact Dumbbell Plot (Replaces Plain Bars)
// ---------------------------------------------------------------------------

interface HabitDumbbellPlotProps {
  records: HabitROIRecord[];
}

function formatSignalTier(tier: HabitROIRecord['signalTier']): string {
  if (tier === 'clear_signal') return 'Clear Signal';
  if (tier === 'early_pattern') return 'Early Pattern';
  return 'Near Flat';
}

/**
 * Monochrome-safe horizontal 1.0 -> 5.0 Dumbbell Plot.
 * - Skipped Mean = hollow circle (○)
 * - Done Mean = high-contrast filled circle (●)
 * - Positive lift (▲) connected by thick solid line; Negative lift (▼) connected by dashed line.
 */
export function HabitDumbbellPlot({ records }: HabitDumbbellPlotProps) {
  const topRecord = records[0] ?? null;

  const takeaway = topRecord
    ? topRecord.delta >= 0
      ? `Top lift: ${topRecord.habitLabel} climbs from ${topRecord.meanSkipped.toFixed(1)} skipped to ${topRecord.meanDone.toFixed(1)} done (+${topRecord.delta.toFixed(2)}).`
      : `Largest contrast: ${topRecord.habitLabel} shifts ${topRecord.delta.toFixed(2)} pts (${topRecord.meanSkipped.toFixed(1)} skip vs ${topRecord.meanDone.toFixed(1)} done).`
    : '';

  const svgW = 312;
  const padL = 10;
  const padR = 54;
  const innerW = svgW - padL - padR;
  const xForScore = (val: number) => {
    const clamped = Math.max(1, Math.min(5, val));
    return padL + ((clamped - 1) / 4) * innerW;
  };

  return (
    <div data-testid="habit-dumbbell-plot">
      {/* Dynamic Plain-English Takeaway + Crisp Legend */}
      <div className="px-4 py-2.5 border-b border-[#252A34] bg-[#12151B] space-y-1.5">
        {takeaway && (
          <p className="text-[11px] leading-snug text-[#E2E8F0]">{takeaway}</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#94A3B8]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full border-[1.5px] border-[#CBD5E1] bg-[#0E1014]" />
              Skip mean
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#F8FAFC]" />
              Done mean
            </span>
          </div>
          <span className="text-[#CBD5E1]">━ Lift ▲ · ┄ Drop ▼</span>
        </div>
      </div>

      {/* Rows */}
      <div className="divide-y divide-[#252A34]">
        {records.map((rec) => {
          const info = PILLAR_INFO[rec.pillar];
          const Icon = info.icon;
          const isPos = rec.delta >= 0;
          const arrow = isPos ? '▲' : '▼';
          const signed = `${isPos ? '+' : ''}${rec.delta.toFixed(2)}`;

          const xSkip = xForScore(rec.meanSkipped);
          const xDone = xForScore(rec.meanDone);
          const lineY = 14;
          const labelGapOk = Math.abs(xDone - xSkip) >= 26;

          return (
            <div
              key={`${rec.habitId}-${rec.targetPillar}`}
              data-testid={`dumbbell-row-${rec.habitId}`}
              className="px-4 py-3 space-y-1.5 bg-[#0E1014]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 rounded border border-[#2D3340] bg-[#0E1014] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#E2E8F0] shrink-0">
                    <Icon className="w-3 h-3 text-[#CBD5E1]" aria-hidden="true" />
                    {info.letter}
                  </span>
                  <span className="text-xs font-medium text-[#F1F5F9] truncate">
                    {rec.habitLabel}
                  </span>
                </div>

                <span className="font-mono text-[10.5px] tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0">
                  n={rec.nDone}/{rec.nSkipped} ·{' '}
                  <strong
                    className={
                      rec.signalTier === 'clear_signal'
                        ? 'font-semibold text-[#F1F5F9]'
                        : 'font-normal text-[#94A3B8]'
                    }
                  >
                    {formatSignalTier(rec.signalTier)}
                  </strong>
                </span>
              </div>

              {/* 1.0 -> 5.0 Horizontal Dumbbell SVG */}
              <svg
                viewBox={`0 0 ${svgW} 32`}
                className="w-full h-[32px] block select-none"
                role="img"
                aria-label={`${rec.habitLabel}: skipped mean ${rec.meanSkipped.toFixed(1)}, done mean ${rec.meanDone.toFixed(1)}, delta ${signed}`}
              >
                {/* Scale track 1.0 .. 5.0 */}
                <line
                  x1={padL}
                  x2={padL + innerW}
                  y1={lineY}
                  y2={lineY}
                  stroke="#252A34"
                  strokeWidth="1.5"
                />

                {/* Ticks 1, 2, 3, 4, 5 */}
                {[1, 2, 3, 4, 5].map((t) => {
                  const tx = xForScore(t);
                  return (
                    <g key={t}>
                      <line
                        x1={tx}
                        x2={tx}
                        y1={lineY - 3}
                        y2={lineY + 3}
                        stroke={t === 3 ? '#475569' : '#252A34'}
                        strokeWidth="1"
                      />
                      <text
                        x={tx}
                        y={30}
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="8"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {t}
                      </text>
                    </g>
                  );
                })}

                {/* Connecting Dumbbell Bar: thick solid for positive, dashed for negative */}
                <line
                  x1={xSkip}
                  y1={lineY}
                  x2={xDone}
                  y2={lineY}
                  stroke={isPos ? '#F1F5F9' : '#94A3B8'}
                  strokeWidth={isPos ? '2.6' : '2'}
                  strokeDasharray={isPos ? undefined : '4 2.5'}
                  strokeLinecap="round"
                />

                {/* Skipped Mean: Hollow circle (○) */}
                <circle
                  cx={xSkip}
                  cy={lineY}
                  r="4.2"
                  fill="#0E1014"
                  stroke="#CBD5E1"
                  strokeWidth="1.8"
                />

                {/* Done Mean: High-contrast filled circle (●) */}
                <circle
                  cx={xDone}
                  cy={lineY}
                  r="4.6"
                  fill="#F8FAFC"
                  stroke="#0E1014"
                  strokeWidth="1.2"
                />

                {/* Direct compact value labels above dots when non-overlapping */}
                {labelGapOk && (
                  <>
                    <text
                      x={xSkip}
                      y={6}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="8"
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                    >
                      {rec.meanSkipped.toFixed(1)}
                    </text>
                    <text
                      x={xDone}
                      y={6}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="8"
                      fontWeight="600"
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                    >
                      {rec.meanDone.toFixed(1)}
                    </text>
                  </>
                )}

                {/* Right-edge direct delta label */}
                <text
                  x={svgW - 2}
                  y={lineY + 3.5}
                  textAnchor="end"
                  fill={isPos ? '#F8FAFC' : '#CBD5E1'}
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {arrow} {signed}
                </text>
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// VISUAL 3 — Day-of-Week Rhythm Chart (Inside Explorer)
// ---------------------------------------------------------------------------

interface DayOfWeekRhythmChartProps {
  rhythm: DayOfWeekRhythmResult;
}

const RHYTHM_METRIC_OPTIONS: ReadonlyArray<{ id: TargetMetric; label: string }> = [
  { id: 'overall', label: 'Overall' },
  { id: 'physical', label: 'P' },
  { id: 'mental', label: 'M' },
  { id: 'spiritual', label: 'S' },
];

export function DayOfWeekRhythmChart({ rhythm }: DayOfWeekRhythmChartProps) {
  const [metric, setMetric] = useState<TargetMetric>('overall');

  const activeMean = rhythm.overallMeans[metric];
  const spreadInfo = useMemo(() => getWeekdayPeakDip(rhythm, metric), [rhythm, metric]);

  const takeaway = useMemo(() => {
    if (activeMean === null) {
      return 'Log a few days across the week to reveal your natural weekday rhythm.';
    }
    if (spreadInfo.hasMeaningfulSpread && spreadInfo.peakDay && spreadInfo.dipDay) {
      const peakScore = (spreadInfo.peakDay[metric] as number).toFixed(1);
      const dipScore = (spreadInfo.dipDay[metric] as number).toFixed(1);
      return `Strongest: ${spreadInfo.peakDay.shortLabel} (${peakScore}) · Quietest: ${spreadInfo.dipDay.shortLabel} (${dipScore}) · Spread ${spreadInfo.spread.toFixed(1)}`;
    }
    if (spreadInfo.qualifyingCount < 5) {
      return `Gathering weekday baseline (${spreadInfo.qualifyingCount}/5 weekdays with 2+ logs).`;
    }
    return `Steady across the week (spread ${spreadInfo.spread.toFixed(2)} pts around ${activeMean.toFixed(1)} avg).`;
  }, [activeMean, metric, spreadInfo]);

  const svgW = 360;
  const svgH = 162;
  const padL = 24;
  const padR = 36;
  const padT = 22;
  const padB = 34;
  const innerW = svgW - padL - padR;
  const innerH = svgH - padT - padB;
  const colStep = innerW / 7;
  const barW = 24;

  const yForVal = (v: number) => padT + ((5 - Math.max(1, Math.min(5, v))) / 4) * innerH;
  const baseY = padT + innerH;

  return (
    <section
      aria-label="Day-of-Week Rhythm Chart"
      data-testid="explorer-weekday-rhythm-section"
      className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#252A34] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">Day-of-Week Rhythm</h2>
          <div
            role="group"
            aria-label="Weekday rhythm pillar selector"
            className="inline-flex rounded-md border border-[#252A34] bg-[#0E1014] p-0.5"
          >
            {RHYTHM_METRIC_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                aria-pressed={metric === opt.id}
                data-testid={`rhythm-metric-${opt.id}`}
                className={`min-h-[26px] rounded px-2 font-mono text-[10px] transition-colors ${
                  metric === opt.id
                    ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[11px] font-mono tabular-nums text-[#E2E8F0]" data-testid="rhythm-takeaway">
          {takeaway}
        </p>
      </div>

      <div className="p-3 bg-[#0E1014]">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Average score by weekday from Monday to Sunday with overall mean line"
          data-testid="weekday-rhythm-svg"
        >
          <defs>
            <pattern
              id="dow-dip-hatch"
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="5" stroke="#94A3B8" strokeWidth="1.2" />
            </pattern>
          </defs>

          {/* Horizontal Y grid ticks 1..5 */}
          {[1, 2, 3, 4, 5].map((tick) => {
            const y = yForVal(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  x2={padL + innerW}
                  y1={y}
                  y2={y}
                  stroke="#1E232D"
                  strokeWidth="1"
                />
                <text
                  x={padL - 5}
                  y={y + 3}
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="8.5"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Weekday Bars + Peak/Dip markers */}
          {rhythm.days.map((day, idx) => {
            const val = day[metric];
            const cx = padL + idx * colStep + colStep / 2;
            const isPeak = spreadInfo.peakDay?.dayIndex === day.dayIndex;
            const isDip = spreadInfo.dipDay?.dayIndex === day.dayIndex;

            const topY = val !== null ? yForVal(val) : baseY;
            const barH = val !== null ? Math.max(4, baseY - topY) : 0;

            return (
              <g key={day.dayIndex}>
                {val !== null ? (
                  <>
                    <rect
                      x={cx - barW / 2}
                      y={topY}
                      width={barW}
                      height={barH}
                      rx="3"
                      fill={isPeak ? '#F1F5F9' : isDip ? 'url(#dow-dip-hatch)' : '#526074'}
                      stroke={isPeak ? '#FFFFFF' : isDip ? '#CBD5E1' : '#788699'}
                      strokeWidth={isPeak || isDip ? '1.3' : '0.8'}
                      strokeDasharray={isDip ? '3 2' : undefined}
                    />

                    {/* Peak dot (●) or Dip hollow marker (○) */}
                    {isPeak && (
                      <circle
                        cx={cx}
                        cy={topY - 5}
                        r="2.6"
                        fill="#FFFFFF"
                      />
                    )}
                    {isDip && (
                      <circle
                        cx={cx}
                        cy={topY - 5}
                        r="2.6"
                        fill="#0E1014"
                        stroke="#E2E8F0"
                        strokeWidth="1.4"
                      />
                    )}

                    {/* Direct numeric value label above bar */}
                    <text
                      x={cx}
                      y={isPeak || isDip ? topY - 10 : topY - 5}
                      textAnchor="middle"
                      fill={isPeak ? '#FFFFFF' : '#CBD5E1'}
                      fontSize="9"
                      fontWeight={isPeak || isDip ? '700' : '500'}
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                    >
                      {val.toFixed(1)}
                    </text>
                  </>
                ) : (
                  <line
                    x1={cx - barW / 2 + 4}
                    x2={cx + barW / 2 - 4}
                    y1={baseY - 1}
                    y2={baseY - 1}
                    stroke="#333B4A"
                    strokeWidth="1.5"
                    strokeDasharray="2 2"
                  />
                )}

                {/* Weekday label + exact n count */}
                <text
                  x={cx}
                  y={baseY + 13}
                  textAnchor="middle"
                  fill={isPeak || isDip ? '#F1F5F9' : '#CBD5E1'}
                  fontSize="9.5"
                  fontWeight={isPeak || isDip ? '700' : '500'}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {day.shortLabel}
                </text>
                <text
                  x={cx}
                  y={baseY + 25}
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize="8"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  n={day.n}
                </text>
              </g>
            );
          })}

          {/* Horizontal dashed overall mean reference line */}
          {activeMean !== null && (() => {
            const meanY = yForVal(activeMean);
            return (
              <g>
                <line
                  x1={padL}
                  x2={padL + innerW}
                  y1={meanY}
                  y2={meanY}
                  stroke="#F1F5F9"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                  opacity="0.85"
                />
                <text
                  x={padL + innerW + 4}
                  y={meanY + 3}
                  textAnchor="start"
                  fill="#E2E8F0"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  μ {activeMean.toFixed(1)}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// ACTION PLAYBOOK SECTION (Live Forecast + Calibration + Ranked Action Cards)
// ---------------------------------------------------------------------------

interface ActionPlaybookSectionProps {
  playbook: ActionPlaybookResult;
  onTriggerAction: (action: PlaybookAction) => void;
}

function getActionIcon(action: PlaybookAction) {
  if (action.type === 'launch_trial') return FlaskConical;
  if (action.type === 'add_spark') return Compass;
  if (action.type === 'open_sleep_settings') return Moon;
  return Search;
}

function categoryCode(category: PlaybookCategory): string {
  switch (category) {
    case 'Lag Risk':
      return 'Lag Risk';
    case 'High-ROI Lever':
      return 'High-ROI Lever';
    case 'Weekly Dip':
      return 'Weekly Dip';
    case 'Synergy':
      return 'Synergy';
    case 'Journal Drainer':
      return 'Journal Drainer';
  }
}

export function ActionPlaybookSection({
  playbook,
  onTriggerAction,
}: ActionPlaybookSectionProps) {
  // Honest Cold-Start Guard (< 7 logged days)
  if (!playbook.calibrated) {
    const pct = Math.min(100, Math.round((playbook.loggedDays / playbook.requiredDays) * 100));
    return (
      <section
        aria-label="Action Playbook Calibration"
        data-testid="playbook-cold-start"
        className="rounded-xl border border-[#252A34] bg-[#161920] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-[#F1F5F9]">Playbook Calibration Progress</h2>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#F1F5F9]">
            {playbook.loggedDays} / {playbook.requiredDays} days logged
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full border border-[#2D3340] bg-[#0E1014]">
          <div
            className="h-full bg-[#F1F5F9] transition-all duration-300"
            style={{ width: `${Math.max(playbook.loggedDays > 0 ? 8 : 0, pct)}%` }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2 pt-1 text-xs">
          <div className="rounded-lg border border-[#252A34] bg-[#0E1014] px-3 py-2.5 space-y-0.5">
            <p className="font-mono text-[10.5px] font-semibold text-[#F1F5F9]">
              Unlocks at Day 7 ({Math.max(0, 7 - playbook.loggedDays)}d left)
            </p>
            <p className="text-[11px] leading-relaxed text-[#94A3B8]">
              Habit Impact Dumbbell Plot, Weekday Rhythm scan, and your first ranked Action Playbook moves.
            </p>
          </div>
          <div className="rounded-lg border border-dashed border-[#2D3340] bg-[#0E1014] px-3 py-2.5 space-y-0.5">
            <p className="font-mono text-[10.5px] font-semibold text-[#CBD5E1]">
              Unlocks at Day 14 ({Math.max(0, 14 - playbook.loggedDays)}d left)
            </p>
            <p className="text-[11px] leading-relaxed text-[#94A3B8]">
              Live Next-Day Lag early warnings, compounding Habit Synergies, and Clear Signal confidence grades.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Actionable Playbook"
      data-testid="action-playbook-section"
      className="space-y-3"
    >
      {/* Detector A: Live Heads-Up Early-Warning Forecast (only when real trigger is active) */}
      {playbook.liveForecast && (() => {
        const forecast = playbook.liveForecast;
        const ActionIcon = getActionIcon(forecast.action);
        return (
          <div
            data-testid="live-forecast-card"
            className="rounded-xl border-2 border-[#F1F5F9] bg-[#161920] p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 text-[#F1F5F9] shrink-0" aria-hidden="true" />
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#F1F5F9] truncate">
                  Live Heads-Up
                </span>
              </div>
              <span className="font-mono text-[10px] tabular-nums text-[#CBD5E1] whitespace-nowrap shrink-0">
                {forecast.confidence} · {forecast.sampleLabel}
              </span>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold leading-snug text-[#F8FAFC]">
                {forecast.headline}
              </p>
              <p className="text-xs leading-relaxed text-[#CBD5E1]">{forecast.detail}</p>
            </div>

            <p className="rounded-lg border border-[#2D3340] bg-[#0E1014] px-3 py-2 text-xs leading-relaxed text-[#E2E8F0]">
              <strong className="font-semibold text-[#FFFFFF]">Today’s move:</strong>{' '}
              {forecast.concreteAction}
            </p>

            <button
              type="button"
              onClick={() => onTriggerAction(forecast.action)}
              data-testid="live-forecast-action-btn"
              className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-[#F1F5F9] px-3.5 py-2 text-xs font-semibold text-[#0E1014] hover:bg-white active:scale-[0.99] transition-all"
            >
              <span className="inline-flex items-center gap-2">
                <ActionIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{forecast.action.label}</span>
              </span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        );
      })()}

      {/* Detector D: Ranked Action Playbook Cards (up to 4) */}
      <div className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#252A34]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0" aria-hidden="true" />
            <h2 className="text-xs font-semibold text-[#F1F5F9]">Ranked Action Playbook</h2>
          </div>
          <span className="font-mono text-[10.5px] tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0">
            {playbook.cards.length} {playbook.cards.length === 1 ? 'move' : 'moves'} · {playbook.loggedDays}d
          </span>
        </div>

        {playbook.cards.length === 0 ? (
          <div
            data-testid="playbook-no-signals"
            className="px-4 py-5 text-xs leading-relaxed text-[#94A3B8]"
          >
            Your logged days are currently steady with no sharp contrast yet. Keep logging naturally—ranked
            moves appear here automatically once a habit, weekday, or journal theme creates clear lift or drag.
          </div>
        ) : (
          <div className="divide-y divide-[#252A34]" data-testid="playbook-cards-list">
            {playbook.cards.map((card, index) => {
              const ActionIcon = getActionIcon(card.action);
              const isClear = card.confidence === 'Clear Signal';
              return (
                <article
                  key={card.id}
                  data-testid={`playbook-card-${index}`}
                  className="p-4 space-y-2.5 bg-[#161920]"
                >
                  {/* 1. Category Tag + Confidence Pill + exact n */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="rounded border border-[#333B4A] bg-[#0E1014] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#E2E8F0]">
                        {categoryCode(card.category)}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          isClear
                            ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                            : 'border-[#475569] bg-[#0E1014] text-[#CBD5E1]'
                        }`}
                      >
                        {card.confidence}
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] tabular-nums text-[#94A3B8] whitespace-nowrap shrink-0">
                      {card.sampleLabel}
                    </span>
                  </div>

                  {/* 2. Plain-English Headline */}
                  <p className="text-sm font-semibold leading-snug text-[#F8FAFC]">
                    {card.headline}
                  </p>

                  {/* 3. Concrete Next Move */}
                  <p className="text-xs leading-relaxed text-[#CBD5E1]">{card.nextMove}</p>

                  {/* 4. 1-Tap Wired Action Button */}
                  <button
                    type="button"
                    onClick={() => onTriggerAction(card.action)}
                    data-testid={`playbook-action-${card.action.type}-${index}`}
                    className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-[#3B4456] bg-[#0E1014] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-[#F1F5F9] hover:bg-[#F1F5F9] hover:text-[#0E1014] active:scale-[0.99] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <ActionIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{card.action.label}</span>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
