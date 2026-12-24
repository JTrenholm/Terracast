import { Brain, Flame, Sun } from 'lucide-react';
import type { Pillar } from '../types/models';

export const PILLAR_INFO: Record<
  Pillar,
  {
    letter: 'P' | 'M' | 'S';
    label: string;
    hint: string;
    icon: typeof Flame;
    colorText: string;
    colorRing: string;
    colorBorder: string;
  }
> = {
  physical: {
    letter: 'P',
    label: 'Physical',
    hint: 'Body & energy',
    icon: Flame,
    colorText: 'text-[#7FB086]',
    colorRing: 'ring-[#7FB086]',
    colorBorder: 'border-[#7FB086]/60',
  },
  mental: {
    letter: 'M',
    label: 'Mental',
    hint: 'Clarity & focus',
    icon: Brain,
    colorText: 'text-[#7BA8C7]',
    colorRing: 'ring-[#7BA8C7]',
    colorBorder: 'border-[#7BA8C7]/60',
  },
  spiritual: {
    letter: 'S',
    label: 'Spiritual',
    hint: 'Groundedness',
    icon: Sun,
    colorText: 'text-[#E2A857]',
    colorRing: 'ring-[#E2A857]',
    colorBorder: 'border-[#E2A857]/60',
  },
};

interface PillarBadgeProps {
  pillar: Pillar;
  showLabel?: boolean;
  compact?: boolean;
}

/**
 * Monochrome-safe pillar identifier: always pairs a distinct icon + letter (P / M / S).
 */
export function PillarBadge({ pillar, showLabel = false, compact = false }: PillarBadgeProps) {
  const info = PILLAR_INFO[pillar];
  const Icon = info.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border border-[#323E37] bg-[#141916] font-mono ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
      } whitespace-nowrap shrink-0`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${info.colorText}`} aria-hidden="true" />
      <span className="font-semibold text-[#EFECE4]">{info.letter}</span>
      {showLabel && (
        <span className="font-sans font-medium text-[#B8C0B6]">{info.label}</span>
      )}
    </span>
  );
}

interface ScorePillProps {
  pillar: Pillar;
  score: number | null;
}

/**
 * Monochrome-safe labeled score badge for Journal Timeline:
 * - High (4–5): solid high-contrast fill
 * - Mid (3): crisp outlined border
 * - Low (1–2): muted dashed border
 * - Unlogged: quiet placeholder
 */
export function PillarScorePill({ pillar, score }: ScorePillProps) {
  const info = PILLAR_INFO[pillar];

  if (score === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-transparent px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#667067]">
        <span>{info.letter}</span>
        <span>–</span>
      </span>
    );
  }

  let styleClass = '';
  if (score >= 4) {
    styleClass = 'bg-[#EFECE4] text-[#131715] border border-[#EFECE4] font-semibold';
  } else if (score === 3) {
    styleClass = 'bg-transparent text-[#EFECE4] border-[1.5px] border-[#CBD3C9] font-medium';
  } else {
    styleClass = 'bg-transparent text-[#A8B0A6] border border-dashed border-[#768077] font-medium';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums ${styleClass}`}
    >
      <span>{info.letter}</span>
      <span>{score}</span>
    </span>
  );
}
