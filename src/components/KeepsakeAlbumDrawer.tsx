import { BookOpen, Heart, Sparkles, X } from 'lucide-react';
import {
  KEEPSAKE_CATALOG,
  type KeepsakeIconId,
  type KeepsakeRecord,
} from '../db/keepsakes';
import { getCompanionBondTier } from '../db/profileStore';
import type { CompanionProfile } from '../types/models';
import { formatReadableDate } from '../utils/dates';
import { CompanionSpeciesIcon } from './CompanionSpeciesIcon';

interface KeepsakeAlbumDrawerProps {
  isOpen: boolean;
  companion: CompanionProfile;
  keepsakes: KeepsakeRecord[];
  highlightedKeepsakeId?: string | null;
  onClose: () => void;
}

/**
 * Crisp 16x16 pixel-style SVG icons for all 22 Camp Keepsakes.
 * Built with Band 1 dark framing and Band 4 bright highlights for 100% B&W legibility.
 */
function KeepsakePixelIcon({ icon }: { icon: KeepsakeIconId }) {
  const renderArt = () => {
    switch (icon) {
      case 'river_stone':
      case 'rain_pebble':
        return (
          <>
            <rect x="3" y="6" width="10" height="6" fill="#4E5B5E" />
            <rect x="4" y="5" width="8" height="7" fill="#6F8084" />
            <rect x="5" y="6" width="5" height="2" fill="#EFECE4" />
            <rect x="6" y="6" width="2" height="1" fill="#FFFFFF" />
            <rect x="4" y="12" width="8" height="1" fill="#181D1B" />
          </>
        );
      case 'relit_ember':
      case 'hearth_ash':
        return (
          <>
            <rect x="4" y="10" width="8" height="3" fill="#3B3530" />
            <rect x="6" y="7" width="4" height="4" fill="#E2A857" />
            <rect x="7" y="4" width="2" height="5" fill="#FFF4C8" />
            <rect x="7" y="6" width="2" height="2" fill="#FFFFFF" />
            <rect x="5" y="4" width="1" height="1" fill="#FFFDF6" />
            <rect x="10" y="5" width="1" height="1" fill="#FFFDF6" />
          </>
        );
      case 'jar_firefly':
        return (
          <>
            <rect x="5" y="2" width="6" height="2" fill="#8C735B" />
            <rect x="4" y="4" width="8" height="9" fill="#233036" />
            <rect x="4" y="4" width="1" height="9" fill="#CBD3C9" />
            <rect x="11" y="4" width="1" height="9" fill="#CBD3C9" />
            <rect x="4" y="12" width="8" height="1" fill="#CBD3C9" />
            <rect x="7" y="7" width="2" height="2" fill="#FFFFFF" />
            <rect x="6" y="8" width="4" height="1" fill="#F8DC8E" />
          </>
        );
      case 'pocket_compass':
        return (
          <>
            <rect x="7" y="2" width="2" height="2" fill="#EFECE4" />
            <rect x="4" y="4" width="8" height="9" fill="#EFECE4" />
            <rect x="5" y="5" width="6" height="7" fill="#1A211D" />
            <rect x="7" y="6" width="2" height="2" fill="#FFFFFF" />
            <rect x="7" y="8" width="2" height="2" fill="#7BA8C7" />
            <rect x="6" y="8" width="4" height="1" fill="#CBD3C9" />
          </>
        );
      case 'pine_needle':
      case 'fern_frond':
        return (
          <>
            <rect x="7" y="3" width="2" height="10" fill="#7FB086" />
            <rect x="4" y="5" width="3" height="1" fill="#EFECE4" />
            <rect x="9" y="5" width="3" height="1" fill="#EFECE4" />
            <rect x="3" y="8" width="4" height="1" fill="#B5DFBA" />
            <rect x="9" y="8" width="4" height="1" fill="#B5DFBA" />
            <rect x="5" y="11" width="6" height="1" fill="#7FB086" />
          </>
        );
      case 'mossy_acorn':
      case 'cedar_cone':
        return (
          <>
            <rect x="7" y="2" width="2" height="2" fill="#8C6B4E" />
            <rect x="4" y="4" width="8" height="3" fill="#5A4636" />
            <rect x="5" y="4" width="6" height="1" fill="#95C49D" />
            <rect x="5" y="7" width="6" height="5" fill="#B98C62" />
            <rect x="6" y="8" width="2" height="2" fill="#FFFDF6" />
            <rect x="7" y="12" width="2" height="1" fill="#8C6B4E" />
          </>
        );
      case 'driftwood':
      case 'birch_bark':
      case 'lichen_twig':
        return (
          <>
            <rect x="2" y="8" width="12" height="3" fill="#B9AD9C" />
            <rect x="3" y="7" width="9" height="1" fill="#EFECE4" />
            <rect x="9" y="5" width="2" height="3" fill="#B9AD9C" />
            <rect x="10" y="4" width="2" height="2" fill="#FFFDF6" />
            <rect x="5" y="9" width="3" height="1" fill="#544B41" />
          </>
        );
      case 'tea_leaf':
      case 'clover_leaf':
        return (
          <>
            <rect x="5" y="4" width="3" height="3" fill="#8CC295" />
            <rect x="8" y="4" width="3" height="3" fill="#B5DFBA" />
            <rect x="5" y="7" width="3" height="3" fill="#6EA378" />
            <rect x="8" y="7" width="3" height="3" fill="#EFECE4" />
            <rect x="7" y="10" width="2" height="4" fill="#5B8562" />
          </>
        );
      case 'feather':
      case 'moon_moth':
        return (
          <>
            <rect x="4" y="11" width="2" height="2" fill="#CBD3C9" />
            <rect x="5" y="9" width="3" height="2" fill="#EFECE4" />
            <rect x="7" y="6" width="4" height="3" fill="#FFFFFF" />
            <rect x="9" y="3" width="3" height="3" fill="#FFF4C8" />
            <rect x="6" y="8" width="4" height="1" fill="#5D6965" />
          </>
        );
      case 'quartz_chip':
      case 'dew_bead':
        return (
          <>
            <rect x="6" y="3" width="4" height="2" fill="#FFFFFF" />
            <rect x="4" y="5" width="8" height="5" fill="#DCE6EC" />
            <rect x="5" y="10" width="6" height="3" fill="#A6B8C2" />
            <rect x="6" y="5" width="2" height="3" fill="#FFFFFF" />
          </>
        );
      case 'shell_button':
        return (
          <>
            <rect x="4" y="4" width="8" height="8" fill="#EFECE4" />
            <rect x="5" y="3" width="6" height="10" fill="#FFFDF6" />
            <rect x="6" y="6" width="1" height="1" fill="#181D1B" />
            <rect x="9" y="6" width="1" height="1" fill="#181D1B" />
            <rect x="6" y="9" width="1" height="1" fill="#181D1B" />
            <rect x="9" y="9" width="1" height="1" fill="#181D1B" />
          </>
        );
      case 'lantern_wick':
      case 'star_seed':
      default:
        return (
          <>
            <rect x="7" y="3" width="2" height="10" fill="#FFFDF6" />
            <rect x="3" y="7" width="10" height="2" fill="#FFFDF6" />
            <rect x="5" y="5" width="6" height="6" fill="#F2C86B" />
            <rect x="7" y="7" width="2" height="2" fill="#FFFFFF" />
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 16 16" className="w-7 h-7" shapeRendering="crispEdges" aria-hidden="true">
      {renderArt()}
    </svg>
  );
}

export function KeepsakeAlbumDrawer({
  isOpen,
  companion,
  keepsakes,
  highlightedKeepsakeId,
  onClose,
}: KeepsakeAlbumDrawerProps) {
  if (!isOpen) return null;

  const bond = getCompanionBondTier(companion.bondPoints);
  const uniqueCollectedCount = new Set(keepsakes.map((k) => k.catalogId)).size;
  const bondPct = Math.round(bond.progressRatio * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Camp Keepsake Album"
      data-testid="keepsake-album-drawer"
      className="fixed inset-0 z-40 flex justify-center bg-black/75"
    >
      <div className="flex h-[100dvh] w-full max-w-[480px] flex-col bg-[#131715] text-[#EFECE4] sm:border-x sm:border-[#2A342E]">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 h-14 px-4 border-b border-[#26302A] bg-[#131715]">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-[#EFECE4] shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-tight text-[#EFECE4] truncate">
              Camp Keepsake Album
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Camp Keepsake Album"
            data-testid="close-keepsakes-drawer-btn"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#2F3B34] bg-[#1B211E] text-[#CBD3C9] hover:border-[#EFECE4] hover:text-[#EFECE4] shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
          {/* Companion Bond Summary Card */}
          <section
            aria-label="Companion bond summary"
            className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#EFECE4] bg-[#131715]">
                <CompanionSpeciesIcon species={companion.species} className="w-8 h-8" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#EFECE4] truncate">
                    {companion.name}
                  </p>
                  <span
                    data-testid="album-bond-tier-badge"
                    className="inline-flex items-center gap-1 rounded-md border border-[#EFECE4] bg-[#EFECE4] px-2 py-0.5 font-mono text-[10px] font-bold text-[#131715] whitespace-nowrap shrink-0"
                  >
                    <Heart className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                    <span>{bond.label}</span>
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#A8B0A6]">{bond.description}</p>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#A8B0A6]">
                <span>Permanent Bond · Never Resets</span>
                <span>
                  {bond.nextPoints !== null
                    ? `${companion.bondPoints} / ${bond.nextPoints} pts`
                    : `${companion.bondPoints} pts · Max Tier`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#323E37] bg-[#111513]">
                <div
                  className="h-full rounded-full bg-[#EFECE4] transition-all duration-300"
                  style={{ width: `${Math.max(companion.bondPoints > 0 ? 6 : 0, bondPct)}%` }}
                />
              </div>
            </div>
          </section>

          {/* Collected Postcards Header */}
          <div className="flex items-baseline justify-between px-0.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A8B0A6]">
              Collected Finds
            </h3>
            <span
              data-testid="keepsake-collected-count"
              className="font-mono text-[11px] tabular-nums text-[#CBD3C9]"
            >
              {keepsakes.length} {keepsakes.length === 1 ? 'postcard' : 'postcards'} ·{' '}
              {uniqueCollectedCount}/{KEEPSAKE_CATALOG.length} unique
            </span>
          </div>

          {keepsakes.length === 0 ? (
            <section
              data-testid="keepsakes-empty-state"
              className="rounded-2xl border border-dashed border-[#3B4840] bg-[#161B18] p-5 text-center space-y-2"
            >
              <Sparkles className="mx-auto w-5 h-5 text-[#CBD3C9]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#EFECE4]">
                No keepsakes tucked away yet
              </p>
              <p className="text-xs leading-relaxed text-[#A8B0A6]">
                {companion.name} brings back at most one quiet keepsake per day when real moments
                happen—weathering a rainy check-in, breaking inertia, tending habits, or returning
                after time away.
              </p>
            </section>
          ) : (
            <ul className="space-y-2.5" data-testid="keepsake-list">
              {keepsakes.map((item) => {
                const isHighlighted = highlightedKeepsakeId === item.id;
                return (
                  <li
                    key={item.id}
                    data-testid={`keepsake-card-${item.date}`}
                    className={`rounded-2xl p-3.5 transition-colors ${
                      isHighlighted
                        ? 'border-2 border-[#EFECE4] bg-[#202723]'
                        : 'border border-[#2C3630] bg-[#1B211E]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3A473F] bg-[#121614]">
                        <KeepsakePixelIcon icon={item.icon} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-[#EFECE4] truncate">
                            {item.title}
                          </h4>
                          <span className="font-mono text-[10px] tabular-nums text-[#A8B0A6] whitespace-nowrap shrink-0">
                            {formatReadableDate(item.date)}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-[#96A298]">
                          {item.weatherSummary}
                        </p>
                        <p className="text-xs leading-relaxed text-[#D6DDD4] pt-0.5">
                          {item.note}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
