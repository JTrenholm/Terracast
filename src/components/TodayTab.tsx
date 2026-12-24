import { useState } from 'react';
import { Check, Eye, FlaskConical, LifeBuoy, SlidersHorizontal, X } from 'lucide-react';
import type { KeepsakeRecord } from '../db/keepsakes';
import { formatBlockLabel } from '../engine/experiments';
import type {
  CheckInPulseSignal,
  CityGrowth,
  CompanionProfile,
  DailyLog,
  Experiment,
  Habit,
  Pillar,
  RollingVitality,
  SandboxDecayPreset,
  SandboxSeasonOverride,
  SandboxTierPreset,
  SandboxWeatherPreset,
  TerrariumEvolution,
  TerrariumSandboxConfig,
  WeatherState,
} from '../types/models';
import { ManageHabitsDrawer } from './ManageHabitsDrawer';
import { PILLAR_INFO, PillarBadge } from './PillarBadge';
import { TerrariumCanvas } from './TerrariumCanvas';

interface TodayTabProps {
  campName?: string;
  companion: CompanionProfile;
  isToughDay: boolean;
  log: DailyLog;
  selectedDate: string;
  habits: Habit[];
  vitality: RollingVitality;
  growth: CityGrowth;
  weather: WeatherState;
  evolution: TerrariumEvolution;
  checkInPulse: CheckInPulseSignal | null;
  keepsakeCount: number;
  unviewedTodayKeepsake: KeepsakeRecord | null;
  sandbox: TerrariumSandboxConfig;
  activeExperiment: Experiment | null;
  onSetPillarScore: (pillar: Pillar, score: number | null) => Promise<void>;
  onToggleHabit: (habitId: string) => Promise<void>;
  onAddHabit: (label: string, pillar: Pillar) => Promise<void>;
  onRenameHabit: (id: string, label: string) => Promise<void>;
  onToggleArchiveHabit: (id: string, active: boolean) => Promise<void>;
  onToggleExperimentAdherence: (experimentId: string, date: string) => Promise<void>;
  onUpdateSandbox: (next: TerrariumSandboxConfig) => void;
  onCompanionTap: () => void;
  onOpenKeepsakes: () => void;
  onViewTodayKeepsake: (keepsake: KeepsakeRecord) => void;
  onOpenHelper: () => void;
}

const SANDBOX_TIERS: ReadonlyArray<{ id: SandboxTierPreset; label: string }> = [
  { id: 'tier0', label: 'Tier 0' },
  { id: 'tier2', label: 'Tier 2' },
  { id: 'tier4', label: 'Tier 4' },
  { id: 'tier5', label: 'Tier 5' },
  { id: 'evergreen3', label: 'Evergreen III' },
];

const SANDBOX_DECAYS: ReadonlyArray<{ id: SandboxDecayPreset; label: string }> = [
  { id: 'pristine', label: 'Pristine (0d)' },
  { id: 'overgrown', label: 'Overgrown (3d)' },
  { id: 'weathered', label: 'Weathered (5d)' },
  { id: 'ruins', label: 'Ruins (8d)' },
  { id: 'restoring', label: 'Restoring' },
];

const SANDBOX_SEASONS: ReadonlyArray<{ id: SandboxSeasonOverride; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'autumn', label: 'Autumn' },
  { id: 'winter', label: 'Winter' },
];

const SANDBOX_WEATHERS: ReadonlyArray<{ id: SandboxWeatherPreset; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'drizzle', label: 'Drizzle' },
  { id: 'storm', label: 'Storm' },
  { id: 'radiant_night', label: 'Radiant Night' },
];

const PILLARS: Pillar[] = ['physical', 'mental', 'spiritual'];
const SCORES = [1, 2, 3, 4, 5] as const;

export function TodayTab({
  campName,
  companion,
  isToughDay,
  log,
  selectedDate,
  habits,
  vitality,
  growth,
  weather,
  evolution,
  checkInPulse,
  keepsakeCount,
  unviewedTodayKeepsake,
  sandbox,
  activeExperiment,
  onSetPillarScore,
  onToggleHabit,
  onAddHabit,
  onRenameHabit,
  onToggleArchiveHabit,
  onToggleExperimentAdherence,
  onUpdateSandbox,
  onCompanionTap,
  onOpenKeepsakes,
  onViewTodayKeepsake,
  onOpenHelper,
}: TodayTabProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeHabits = habits.filter((h) => h.active);
  const completedSet = new Set(log.completedHabitIds);
  const completedActiveCount = activeHabits.filter((h) => completedSet.has(h.id)).length;
  const activeBlock = activeExperiment ? activeExperiment.schedule[selectedDate] : undefined;
  const followedTodayBlock =
    activeExperiment && activeBlock ? activeExperiment.adherence[selectedDate] === true : false;

  return (
    <div className="space-y-4">
      {/* Hero: Live Pixel-Art Terrarium */}
      <TerrariumCanvas
        campName={campName}
        companion={companion}
        isToughDay={isToughDay}
        growth={growth}
        weather={weather}
        evolution={evolution}
        checkInPulse={checkInPulse}
        keepsakeCount={keepsakeCount}
        unviewedTodayKeepsake={unviewedTodayKeepsake}
        onCompanionTap={onCompanionTap}
        onOpenKeepsakes={onOpenKeepsakes}
        onViewTodayKeepsake={onViewTodayKeepsake}
      />

      {/* Non-Destructive Time-Lapse Visual Sandbox Strip (only visible when toggled ON in Settings) */}
      {sandbox.enabled && (
        <section
          aria-label="Terrarium visual time-lapse sandbox"
          data-testid="visual-sandbox-strip"
          className="rounded-2xl border-2 border-[#EFECE4] bg-[#161B18] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Eye className="w-3.5 h-3.5 text-[#EFECE4] shrink-0" aria-hidden="true" />
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#EFECE4] truncate">
                Visual Sandbox · Read-Only
              </span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSandbox({ ...sandbox, enabled: false })}
              data-testid="exit-sandbox-btn"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[#EFECE4] bg-[#EFECE4] px-2.5 font-mono text-[10px] font-bold text-[#131715] hover:bg-white shrink-0"
            >
              <X className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
              <span>Exit Sandbox</span>
            </button>
          </div>

          {/* Tier / Age Preset */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-[#A8B0A6]">
              Tier / Age
            </span>
            <div className="flex flex-wrap gap-1">
              {SANDBOX_TIERS.map((opt) => {
                const active = sandbox.tierPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-tier-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, tierPreset: opt.id })}
                    className={`min-h-[28px] rounded-lg border px-2 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                        : 'border-[#313D36] bg-[#111513] text-[#CBD3C9] hover:border-[#6A786F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Neglect / Ruins Preset */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-[#A8B0A6]">
              Neglect / Ruins
            </span>
            <div className="flex flex-wrap gap-1">
              {SANDBOX_DECAYS.map((opt) => {
                const active = sandbox.decayPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-decay-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, decayPreset: opt.id })}
                    className={`min-h-[28px] rounded-lg border px-2 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                        : 'border-[#313D36] bg-[#111513] text-[#CBD3C9] hover:border-[#6A786F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Season Override */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-[#A8B0A6]">
              Season
            </span>
            <div className="flex flex-wrap gap-1">
              {SANDBOX_SEASONS.map((opt) => {
                const active = sandbox.seasonOverride === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-season-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, seasonOverride: opt.id })}
                    className={`min-h-[28px] rounded-lg border px-2 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                        : 'border-[#313D36] bg-[#111513] text-[#CBD3C9] hover:border-[#6A786F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weather Quick-Test */}
          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-[#A8B0A6]">
              Weather
            </span>
            <div className="flex flex-wrap gap-1">
              {SANDBOX_WEATHERS.map((opt) => {
                const active = sandbox.weatherPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-weather-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, weatherPreset: opt.id })}
                    className={`min-h-[28px] rounded-lg border px-2 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-[#EFECE4] bg-[#EFECE4] font-bold text-[#131715]'
                        : 'border-[#313D36] bg-[#111513] text-[#CBD3C9] hover:border-[#6A786F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Tri-Pillar Check-In Card */}
      <section
        aria-label="Tri-pillar daily check-in"
        data-tour="vitality-checkin"
        className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-4"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#EFECE4] tracking-tight">
            Vitality Check-In
          </h2>
          <span className="text-xs text-[#A8B0A6] font-mono tabular-nums">
            {vitality.overall !== null
              ? `7d avg ${vitality.overall.toFixed(1)}`
              : 'Tap 1–5 to tune'}
          </span>
        </div>

        <div className="space-y-3.5">
          {PILLARS.map((pillarId) => {
            const info = PILLAR_INFO[pillarId];
            const currentScore = log[pillarId];
            const rollingAvg = vitality[pillarId];

            return (
              <div key={pillarId} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PillarBadge pillar={pillarId} compact />
                    <span className="text-sm font-medium text-[#EFECE4]">
                      {info.label}
                    </span>
                    <span className="text-xs text-[#8E988E] hidden xs:inline">
                      · {info.hint}
                    </span>
                  </div>
                  <span
                    data-testid={`rolling-avg-${pillarId}`}
                    className={`font-mono text-xs tabular-nums ${
                      rollingAvg !== null ? 'text-[#EFECE4] font-medium' : 'text-[#768077]'
                    }`}
                  >
                    {rollingAvg !== null ? `7d ${rollingAvg.toFixed(1)}` : '7d —'}
                  </span>
                </div>

                <div
                  className="grid grid-cols-5 gap-2"
                  role="group"
                  aria-label={`${info.label} rating`}
                >
                  {SCORES.map((value) => {
                    const isSelected = currentScore === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`${info.label} score ${value}`}
                        onClick={() =>
                          void onSetPillarScore(pillarId, isSelected ? null : value)
                        }
                        className={`min-h-[44px] rounded-xl text-sm font-mono tabular-nums transition-all duration-150 active:scale-95 ${
                          isSelected
                            ? `bg-[#EFECE4] text-[#131715] border-2 border-[#EFECE4] font-bold ring-2 ring-offset-2 ring-offset-[#1B211E] ${info.colorRing}`
                            : 'border border-[#313D36] bg-[#141916] text-[#CBD3C9] hover:border-[#4D5E54] hover:text-[#EFECE4]'
                        }`}
                      >
                        {value}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily Habits Card */}
      <section
        aria-label="Daily habits"
        data-tour="habits-card"
        className="rounded-2xl border border-[#2C3630] bg-[#1B211E] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-[#EFECE4] tracking-tight">
              Daily Habits
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#A8B0A6]">
              {completedActiveCount}/{activeHabits.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#35433B] bg-[#151A17] text-xs font-medium text-[#EFECE4] hover:bg-[#212924] transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Manage Habits</span>
          </button>
        </div>

        {activeHabits.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#36443B] bg-[#141916] px-4 py-5 text-center">
            <p className="text-sm text-[#CBD3C9]">No active habits right now.</p>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mt-2 text-xs font-semibold text-[#EFECE4] underline underline-offset-4"
            >
              Add or restore habits
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {activeHabits.map((habit) => {
              const checked = completedSet.has(habit.id);
              return (
                <li key={habit.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => void onToggleHabit(habit.id)}
                    className={`w-full flex items-center gap-3 min-h-[52px] px-3.5 py-2.5 rounded-xl text-left transition-all duration-150 active:scale-[0.99] ${
                      checked
                        ? 'border-2 border-[#EFECE4] bg-[#212924]'
                        : 'border border-[#2E3A33] bg-[#141916] hover:border-[#44544A]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition-colors ${
                        checked
                          ? 'border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                          : 'border-[#5A685E] bg-[#1B211E]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>

                    <span className="flex-1 min-w-0">
                      <span
                        className={`block text-sm truncate transition-colors ${
                          checked ? 'font-semibold text-[#EFECE4]' : 'font-medium text-[#D5DBD2]'
                        }`}
                      >
                        {habit.label}
                      </span>
                    </span>

                    <PillarBadge pillar={habit.pillar} compact />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Slim, zero-clutter Active Trial check-in card (only when an active trial covers selectedDate) */}
      {activeExperiment && activeBlock && (
        <section
          aria-label="Active trial check-in"
          data-testid="today-active-trial-card"
          className="rounded-2xl border border-[#2C3630] bg-[#1B211E] px-4 py-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="w-4 h-4 text-[#CBD3C9] shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#EFECE4] truncate">
                {activeExperiment.title}
              </span>
            </div>
            <span
              data-testid="today-trial-block-pill"
              className="rounded-lg border border-[#3B4B42] bg-[#141916] px-2 py-0.5 font-mono text-[11px] font-medium text-[#EFECE4] whitespace-nowrap shrink-0"
            >
              {formatBlockLabel(activeBlock, activeExperiment)}
            </span>
          </div>

          <button
            type="button"
            aria-pressed={followedTodayBlock}
            data-testid="today-trial-adherence-btn"
            onClick={() => void onToggleExperimentAdherence(activeExperiment.id, selectedDate)}
            className={`w-full flex items-center justify-between gap-3 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all active:scale-[0.99] ${
              followedTodayBlock
                ? 'border-2 border-[#EFECE4] bg-[#EFECE4] text-[#131715]'
                : 'border border-[#3B4B42] bg-[#141916] text-[#EFECE4] hover:border-[#EFECE4]'
            }`}
          >
            <span>Followed today&apos;s block</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px]">
              {followedTodayBlock ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
                  <span>Logged</span>
                </>
              ) : (
                <span>Tap to log</span>
              )}
            </span>
          </button>
        </section>
      )}

      {/* Activated Pass 2 Stuck / Off? Helper Button */}
      <div className="pt-1">
        <button
          type="button"
          onClick={onOpenHelper}
          data-testid="open-helper-button"
          data-tour="stuck-button"
          className="w-full inline-flex items-center justify-center gap-2.5 min-h-[50px] px-5 rounded-full border-2 border-[#EFECE4] bg-[#EFECE4] text-sm font-semibold text-[#131715] hover:bg-[#FAF7F0] active:scale-[0.99] transition-all shadow-sm"
        >
          <LifeBuoy className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
          <span>Stuck or feeling off?</span>
        </button>
      </div>

      <ManageHabitsDrawer
        isOpen={drawerOpen}
        habits={habits}
        onClose={() => setDrawerOpen(false)}
        onAddHabit={onAddHabit}
        onRenameHabit={onRenameHabit}
        onToggleArchiveHabit={onToggleArchiveHabit}
      />
    </div>
  );
}
