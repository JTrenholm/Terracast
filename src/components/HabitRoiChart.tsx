import type { HabitROIRecord } from '../engine/analytics';
import { PILLAR_INFO } from './PillarBadge';

interface HabitRoiChartProps {
  records: HabitROIRecord[];
}

function formatSignalTier(tier: HabitROIRecord['signalTier']): string {
  if (tier === 'clear_signal') return 'Clear Signal';
  if (tier === 'early_pattern') return 'Early Pattern';
  return 'Near Flat';
}

/**
 * Monochrome-safe horizontal diverging bar chart built with pure crisp SVG.
 * - Positive lifts extend RIGHT with a solid high-luminance bar + explicit ▲ +X.XX label.
 * - Negative lifts extend LEFT with an outlined diagonal-hatched bar + explicit ▼ -X.XX label.
 */
export function HabitRoiChart({ records }: HabitRoiChartProps) {
  const maxAbs = Math.max(1.2, ...records.map((r) => Math.abs(r.delta)));

  return (
    <div className="divide-y divide-[#252A34]" data-testid="habit-roi-chart">
      {records.map((rec) => {
        const info = PILLAR_INFO[rec.pillar];
        const Icon = info.icon;
        const isPos = rec.delta >= 0;
        const ratio = Math.min(1, Math.abs(rec.delta) / maxAbs);
        const halfWidth = 86;
        const barW = Math.max(3, Math.round(ratio * halfWidth));
        const centerX = 94;
        const barX = isPos ? centerX : centerX - barW;
        const signed = `${isPos ? '+' : ''}${rec.delta.toFixed(2)}`;
        const arrow = isPos ? '▲' : '▼';
        const hatchId = `roi-hatch-${rec.habitId.replace(/[^a-z0-9]/gi, '')}-${rec.targetPillar}`;

        return (
          <div key={`${rec.habitId}-${rec.targetPillar}`} className="px-4 py-3 space-y-2">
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

              <span
                className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                  isPos ? 'text-[#F8FAFC]' : 'text-[#CBD5E1]'
                }`}
              >
                {arrow} {signed}
              </span>
            </div>

            {/* Crisp monochrome-safe diverging SVG bar */}
            <svg
              viewBox="0 0 188 18"
              className="w-full h-[18px] block"
              role="img"
              aria-label={`${rec.habitLabel} lift ${signed} points across ${rec.nDone} done days vs ${rec.nSkipped} skipped days`}
            >
              <defs>
                <pattern
                  id={hatchId}
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="5"
                    stroke="#94A3B8"
                    strokeWidth="1.4"
                  />
                </pattern>
              </defs>

              {/* Baseline track */}
              <rect
                x="4"
                y="6"
                width="180"
                height="6"
                rx="1.5"
                fill="#0E1014"
                stroke="#252A34"
                strokeWidth="0.8"
              />

              {/* Diverging bar: solid bright fill for positive, outlined diagonal hatch for negative */}
              {isPos ? (
                <rect
                  x={barX}
                  y="4"
                  width={barW}
                  height="10"
                  rx="1.5"
                  fill={rec.signalTier === 'clear_signal' ? '#F1F5F9' : '#94A3B8'}
                />
              ) : (
                <rect
                  x={barX}
                  y="4"
                  width={barW}
                  height="10"
                  rx="1.5"
                  fill={`url(#${hatchId})`}
                  stroke="#E2E8F0"
                  strokeWidth="1.2"
                />
              )}

              {/* Zero center line */}
              <line
                x1={centerX}
                y1="1"
                x2={centerX}
                y2="17"
                stroke="#64748B"
                strokeWidth="1.2"
              />
            </svg>

            <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#94A3B8] font-mono tabular-nums">
              <span className="whitespace-nowrap">
                Done {rec.meanDone.toFixed(1)} vs Skip {rec.meanSkipped.toFixed(1)}
              </span>
              <span className="whitespace-nowrap shrink-0">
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
          </div>
        );
      })}
    </div>
  );
}
