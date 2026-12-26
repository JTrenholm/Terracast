import { useEffect, useState } from 'react';
import { Check, Eye, FlaskConical, LifeBuoy, Minus, Plus, SlidersHorizontal, X } from 'lucide-react';
import type { KeepsakeRecord } from '../db/keepsakes';
import { formatBlockLabel } from '../engine/experiments';
import {
  formatMinutesToTime12,
  hasAnyPillarLogged,
  hasSlotAnyPillarLogged,
  isValidPillarScore,
  parseTimeToMinutes,
} from '../engine/vitality';
import type {
  CheckInPulseSignal,
  CheckInSlot,
  CityGrowth,
  CompanionProfile,
  DailyLog,
  Experiment,
  Habit,
  HabitTrackerConfig,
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
  todayKey: string;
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
  onSetPillarScore: (pillar: Pillar, score: number | null, slot: CheckInSlot) => Promise<void>;
  onToggleHabit: (habitId: string) => Promise<void>;
  onSetTrackerValue: (habitId: string, value: number | string | null) => Promise<void>;
  onAddHabit: (label: string, pillar: Pillar, config?: HabitTrackerConfig) => Promise<void>;
  onRenameHabit: (id: string, label: string) => Promise<void>;
  onUpdateHabit: (habit: Habit) => Promise<void>;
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

function resolveDefaultSlot(dateKey: string, todayKey: string, log: DailyLog): CheckInSlot {
  if (dateKey === todayKey) {
    return new Date().getHours() < 14 ? 'am' : 'pm';
  }
  return hasSlotAnyPillarLogged(log.pm) ? 'pm' : 'am';
}

export function TodayTab({
  campName,
  companion,
  isToughDay,
  log,
  selectedDate,
  todayKey,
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
  onSetTrackerValue,
  onAddHabit,
  onRenameHabit,
  onUpdateHabit,
  onToggleArchiveHabit,
  onToggleExperimentAdherence,
  onUpdateSandbox,
  onCompanionTap,
  onOpenKeepsakes,
  onViewTodayKeepsake,
  onOpenHelper,
}: TodayTabProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState<CheckInSlot>(() =>
    resolveDefaultSlot(selectedDate, todayKey, log)
  );

  // Smartly pick AM/PM when switching calendar dates
  useEffect(() => {
    setActiveSlot(resolveDefaultSlot(selectedDate, todayKey, log));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, todayKey]);

  const hasExplicitSlots = hasSlotAnyPillarLogged(log.am) || hasSlotAnyPillarLogged(log.pm);
  const isLegacySingleEntry = !hasExplicitSlots && hasAnyPillarLogged(log);
  const amHasLogged = hasSlotAnyPillarLogged(log.am) || (isLegacySingleEntry && activeSlot === 'am');
  const pmHasLogged = hasSlotAnyPillarLogged(log.pm) || (isLegacySingleEntry && activeSlot === 'pm');

  const activeHabits = habits.filter((h) => h.active);
  const completedSet = new Set(log.completedHabitIds);
  const completedActiveCount = activeHabits.filter((h) => completedSet.has(h.id)).length;
  const activeBlock = activeExperiment ? activeExperiment.schedule[selectedDate] : undefined;
  const followedTodayBlock =
    activeExperiment && activeBlock ? activeExperiment.adherence[selectedDate] === true : false;

  return (
    <div className="space-y-5">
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
          className="rounded-3xl border-2 border-[#EFECE4] bg-[#161B18] p-4 space-y-2.5"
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
              className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-[#EFECE4] px-2.5 font-mono text-[10px] font-bold text-[#111412] hover:bg-white shrink-0 touch-manipulation"
            >
              <X className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
              <span>Exit Sandbox</span>
            </button>
          </div>

          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-neutral-400">
              Tier / Age
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SANDBOX_TIERS.map((opt) => {
                const active = sandbox.tierPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-tier-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, tierPreset: opt.id })}
                    className={`min-h-[28px] rounded-full px-2.5 font-mono text-[10px] transition-colors touch-manipulation ${
                      active
                        ? 'bg-[#EFECE4] font-bold text-[#111412]'
                        : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-neutral-400">
              Neglect / Ruins
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SANDBOX_DECAYS.map((opt) => {
                const active = sandbox.decayPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-decay-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, decayPreset: opt.id })}
                    className={`min-h-[28px] rounded-full px-2.5 font-mono text-[10px] transition-colors touch-manipulation ${
                      active
                        ? 'bg-[#EFECE4] font-bold text-[#111412]'
                        : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-neutral-400">
              Season
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SANDBOX_SEASONS.map((opt) => {
                const active = sandbox.seasonOverride === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-season-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, seasonOverride: opt.id })}
                    className={`min-h-[28px] rounded-full px-2.5 font-mono text-[10px] transition-colors touch-manipulation ${
                      active
                        ? 'bg-[#EFECE4] font-bold text-[#111412]'
                        : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wide text-neutral-400">
              Weather
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SANDBOX_WEATHERS.map((opt) => {
                const active = sandbox.weatherPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`sandbox-weather-${opt.id}`}
                    onClick={() => onUpdateSandbox({ ...sandbox, weatherPreset: opt.id })}
                    className={`min-h-[28px] rounded-full px-2.5 font-mono text-[10px] transition-colors touch-manipulation ${
                      active
                        ? 'bg-[#EFECE4] font-bold text-[#111412]'
                        : 'bg-[#1E2421] text-neutral-300 hover:bg-[#27302C]'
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

      {/* Tri-Pillar Vitality Check-In Card */}
      <section
        aria-label="Tri-pillar daily check-in"
        data-tour="vitality-checkin"
        className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 pb-6 space-y-4 overflow-visible"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-[15px] font-semibold text-[#EFECE4] tracking-tight whitespace-nowrap">
              Vitality Check-In
            </h2>

            {/* Sleek optional AM | PM tonal segmented toggle */}
            <div
              role="group"
              aria-label="Check-in time of day"
              data-testid="checkin-slot-toggle"
              className="inline-flex items-center rounded-full bg-[#1E2421] p-0.5 shrink-0"
            >
              {(['am', 'pm'] as const).map((slotId) => {
                const selected = activeSlot === slotId;
                const hasData = slotId === 'am' ? amHasLogged : pmHasLogged;
                return (
                  <button
                    key={slotId}
                    type="button"
                    aria-pressed={selected}
                    data-testid={`checkin-slot-${slotId}`}
                    onClick={() => setActiveSlot(slotId)}
                    className={`inline-flex items-center gap-1 min-h-[26px] rounded-full px-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-wide transition-colors touch-manipulation ${
                      selected
                        ? 'bg-[#EFECE4] text-[#111412]'
                        : 'text-neutral-400 hover:text-[#EFECE4]'
                    }`}
                  >
                    <span>{slotId.toUpperCase()}</span>
                    {hasData && (
                      <span
                        aria-hidden="true"
                        data-testid={`checkin-slot-dot-${slotId}`}
                        className={`h-1.5 w-1.5 rounded-full ${
                          selected ? 'bg-[#111412]' : 'bg-[#EFECE4]/75'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <span className="text-xs text-neutral-400 font-mono tabular-nums whitespace-nowrap shrink-0">
            {vitality.overall !== null
              ? `7d avg ${vitality.overall.toFixed(1)}`
              : 'Tap 1–5 to tune'}
          </span>
        </div>

        <div className="space-y-4">
          {PILLARS.map((pillarId) => {
            const info = PILLAR_INFO[pillarId];
            const amVal = isValidPillarScore(log.am?.[pillarId]) ? (log.am![pillarId] as number) : null;
            const pmVal = isValidPillarScore(log.pm?.[pillarId]) ? (log.pm![pillarId] as number) : null;
            const legacyFallback =
              amVal === null && pmVal === null && isValidPillarScore(log[pillarId])
                ? log[pillarId]
                : null;
            const currentScore =
              activeSlot === 'am' ? (amVal ?? legacyFallback) : (pmVal ?? legacyFallback);
            const rollingAvg = vitality[pillarId];
            const hasPair = amVal !== null && pmVal !== null;
            const shift = hasPair ? pmVal - amVal : null;

            return (
              <div key={pillarId} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PillarBadge pillar={pillarId} compact />
                    <span className="text-sm font-medium text-[#EFECE4]">
                      {info.label}
                    </span>
                    <span className="text-xs text-neutral-500 hidden xs:inline">
                      · {info.hint}
                    </span>
                  </div>
                  <span
                    data-testid={`rolling-avg-${pillarId}`}
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      rollingAvg !== null ? 'text-neutral-300 font-medium' : 'text-neutral-500'
                    }`}
                  >
                    {rollingAvg !== null ? `7d ${rollingAvg.toFixed(1)}` : '7d —'}
                  </span>
                </div>

                <div
                  className="grid grid-cols-5 gap-2"
                  role="group"
                  aria-label={`${info.label} ${activeSlot.toUpperCase()} rating`}
                >
                  {SCORES.map((value) => {
                    const isSelected = currentScore === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`${info.label} ${activeSlot.toUpperCase()} score ${value}`}
                        onClick={() =>
                          void onSetPillarScore(pillarId, isSelected ? null : value, activeSlot)
                        }
                        className={`min-h-[44px] rounded-2xl text-sm font-mono tabular-nums transition-all duration-150 active:scale-95 touch-manipulation ${
                          isSelected
                            ? 'bg-[#EFECE4] text-[#111412] font-bold shadow-xs'
                            : 'bg-[#1E2421] text-neutral-300 font-medium hover:bg-[#262E2A] hover:text-[#EFECE4]'
                        }`}
                      >
                        {value}
                      </button>
                    );
                  })}
                </div>

                {/* Quiet monochrome within-day shift readout when both AM and PM are logged */}
                {hasPair && shift !== null && (
                  <p
                    data-testid={`pillar-shift-${pillarId}`}
                    className="font-mono text-[11px] leading-snug tabular-nums text-neutral-400 flex items-center justify-between pt-0.5 px-0.5"
                  >
                    <span>
                      AM {amVal} → PM {pmVal}
                    </span>
                    <span className={shift !== 0 ? 'text-[#EFECE4] font-medium' : 'text-neutral-400'}>
                      {shift > 0 ? `▲ +${shift}` : shift < 0 ? `▼ ${shift}` : 'Steady'}
                    </span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily Habits Card */}
      <section
        aria-label="Daily habits"
        data-tour="habits-card"
        className="rounded-3xl border border-white/[0.06] bg-[#161B18] p-5 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-[15px] font-semibold text-[#EFECE4] tracking-tight">
              Daily Habits
            </h2>
            <span className="font-mono text-xs tabular-nums text-neutral-400">
              {completedActiveCount}/{activeHabits.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-[#1E2421] text-xs font-medium text-neutral-200 hover:bg-[#262E2A] hover:text-[#EFECE4] transition-colors whitespace-nowrap shrink-0 touch-manipulation"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Manage</span>
          </button>
        </div>

        {activeHabits.length === 0 ? (
          <div className="rounded-2xl bg-[#1E2421] px-4 py-6 text-center">
            <p className="text-sm text-neutral-300">No active habits right now.</p>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="mt-2 text-xs font-semibold text-[#EFECE4] underline underline-offset-4 touch-manipulation"
            >
              Add or restore habits
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {activeHabits.map((habit) => {
              const checked = completedSet.has(habit.id);
              const inputType = habit.inputType ?? 'check';
              const rawVal = log.trackerValues?.[habit.id];

              if (inputType === 'number') {
                const numericVal =
                  typeof rawVal === 'number'
                    ? rawVal
                    : typeof rawVal === 'string' && rawVal !== '' && Number.isFinite(Number(rawVal))
                      ? Number(rawVal)
                      : null;
                const unitLabel = habit.unit?.trim() || '';
                const usesHalfStep =
                  /^(hr|hrs|hour|hours|h)$/i.test(unitLabel) ||
                  (typeof habit.targetValue === 'number' && !Number.isInteger(habit.targetValue));
                const stepSize = usesHalfStep ? 0.5 : 1;
                const targetNum =
                  habit.targetValue !== undefined &&
                  habit.targetValue !== '' &&
                  Number.isFinite(Number(habit.targetValue))
                    ? Number(habit.targetValue)
                    : null;
                const dirSymbol = habit.targetDirection === 'at_most' ? '≤' : '≥';
                const targetHint =
                  targetNum !== null
                    ? `${dirSymbol} ${targetNum}${unitLabel ? ` ${unitLabel}` : ''}`
                    : unitLabel || 'Number';

                const bump = (delta: number) => {
                  const base = numericVal ?? (delta > 0 && targetNum !== null ? Math.max(0, targetNum - stepSize) : 0);
                  const next = Math.max(0, Math.round((base + delta) * 100) / 100);
                  void onSetTrackerValue(habit.id, next === 0 && numericVal !== null ? null : next);
                };

                return (
                  <li
                    key={habit.id}
                    data-testid={`habit-number-row-${habit.id}`}
                    className={`rounded-2xl px-3.5 py-3 transition-colors space-y-2.5 ${
                      checked ? 'bg-[#131715]' : 'bg-[#1E2421]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          checked
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'border-[1.5px] border-white/25 bg-[#161B18]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="block text-sm font-medium leading-snug text-[#EFECE4] break-words">
                          {habit.label}
                        </span>
                        <span className="block font-mono text-[11px] tabular-nums text-neutral-400">
                          {targetHint}
                        </span>
                      </div>
                      <PillarBadge pillar={habit.pillar} compact />
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-9">
                      <div className="inline-flex items-center rounded-xl bg-[#161B18] border border-white/[0.08] p-1 gap-1">
                        <button
                          type="button"
                          onClick={() => bump(-stepSize)}
                          aria-label={`Decrease ${habit.label}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E2421] text-[#EFECE4] hover:bg-[#2A332E] active:scale-95 transition-all touch-manipulation"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <div className="flex items-center gap-1 px-1.5">
                          <input
                            type="number"
                            inputMode="decimal"
                            step={stepSize}
                            min={0}
                            value={numericVal ?? ''}
                            placeholder="—"
                            aria-label={`${habit.label} value`}
                            onChange={(e) => {
                              const str = e.target.value.trim();
                              if (!str) {
                                void onSetTrackerValue(habit.id, null);
                                return;
                              }
                              const parsed = Number(str);
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                void onSetTrackerValue(habit.id, Math.round(parsed * 100) / 100);
                              }
                            }}
                            className="w-16 bg-transparent text-center font-mono text-base sm:text-sm font-semibold tabular-nums text-[#EFECE4] placeholder:text-neutral-500 focus:outline-none"
                          />
                          {unitLabel && (
                            <span className="font-mono text-[11px] text-neutral-400 pr-1">
                              {unitLabel}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => bump(stepSize)}
                          aria-label={`Increase ${habit.label}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFECE4] text-[#111412] hover:bg-white active:scale-95 transition-all touch-manipulation"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
                        </button>
                      </div>

                      {numericVal !== null && (
                        <button
                          type="button"
                          onClick={() => void onSetTrackerValue(habit.id, null)}
                          aria-label={`Clear ${habit.label}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.08] hover:text-[#EFECE4] touch-manipulation"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              }

              if (inputType === 'time') {
                const timeStr = typeof rawVal === 'string' ? rawVal : '';
                const targetMins =
                  typeof habit.targetValue === 'string'
                    ? parseTimeToMinutes(habit.targetValue)
                    : null;
                const targetLabel =
                  targetMins !== null
                    ? `${habit.targetDirection === 'at_least' ? 'after' : 'by'} ${formatMinutesToTime12(targetMins)}`
                    : 'Log time';

                return (
                  <li
                    key={habit.id}
                    data-testid={`habit-time-row-${habit.id}`}
                    className={`rounded-2xl px-3.5 py-3 transition-colors space-y-2.5 ${
                      checked ? 'bg-[#131715]' : 'bg-[#1E2421]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          checked
                            ? 'bg-[#EFECE4] text-[#111412]'
                            : 'border-[1.5px] border-white/25 bg-[#161B18]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="block text-sm font-medium leading-snug text-[#EFECE4] break-words">
                          {habit.label}
                        </span>
                        <span className="block font-mono text-[11px] tabular-nums text-neutral-400">
                          {targetLabel}
                        </span>
                      </div>
                      <PillarBadge pillar={habit.pillar} compact />
                    </div>

                    <div className="flex items-center gap-2 pl-9">
                      <input
                        type="time"
                        value={timeStr}
                        aria-label={`${habit.label} time`}
                        onChange={(e) => {
                          const next = e.target.value.trim();
                          void onSetTrackerValue(habit.id, next || null);
                        }}
                        className="min-h-[40px] rounded-xl border border-white/[0.08] bg-[#161B18] px-3 font-mono text-base sm:text-sm font-medium tabular-nums text-[#EFECE4] focus:border-[#EFECE4] focus:outline-none touch-manipulation"
                      />
                      {timeStr && (
                        <button
                          type="button"
                          onClick={() => void onSetTrackerValue(habit.id, null)}
                          aria-label={`Clear ${habit.label} time`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.08] hover:text-[#EFECE4] touch-manipulation"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              }

              return (
                <li key={habit.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => void onToggleHabit(habit.id)}
                    className={`w-full flex items-center gap-3 min-h-[54px] px-3.5 py-3 rounded-2xl text-left transition-all duration-150 active:scale-[0.99] touch-manipulation ${
                      checked
                        ? 'bg-[#131715]'
                        : 'bg-[#1E2421] hover:bg-[#252D29]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        checked
                          ? 'bg-[#EFECE4] text-[#111412]'
                          : 'border-[1.5px] border-white/25 bg-[#161B18]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>

                    <span className="flex-1 min-w-0">
                      <span
                        className={`block text-sm leading-snug break-words transition-all ${
                          checked
                            ? 'font-medium text-[#EFECE4] opacity-60 line-through decoration-white/30'
                            : 'font-medium text-[#EFECE4]'
                        }`}
                      >
                        {habit.label}
                      </span>
                    </span>

                    <div className={checked ? 'opacity-60' : ''}>
                      <PillarBadge pillar={habit.pillar} compact />
                    </div>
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
          className="rounded-3xl border border-white/[0.06] bg-[#161B18] px-5 py-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="w-4 h-4 text-neutral-300 shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#EFECE4] leading-snug break-words">
                {activeExperiment.title}
              </span>
            </div>
            <span
              data-testid="today-trial-block-pill"
              className="rounded-full bg-[#1E2421] px-2.5 py-1 font-mono text-[11px] font-medium text-[#EFECE4] whitespace-nowrap shrink-0"
            >
              {formatBlockLabel(activeBlock, activeExperiment)}
            </span>
          </div>

          <button
            type="button"
            aria-pressed={followedTodayBlock}
            data-testid="today-trial-adherence-btn"
            onClick={() => void onToggleExperimentAdherence(activeExperiment.id, selectedDate)}
            className={`w-full flex items-center justify-between gap-3 min-h-[44px] px-4 py-2 rounded-2xl text-xs font-semibold transition-all active:scale-[0.99] touch-manipulation ${
              followedTodayBlock
                ? 'bg-[#EFECE4] text-[#111412]'
                : 'bg-[#1E2421] text-[#EFECE4] hover:bg-[#262E2A]'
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

      {/* Stuck / Off? Helper Button */}
      <div className="pt-1">
        <button
          type="button"
          onClick={onOpenHelper}
          data-testid="open-helper-button"
          data-tour="stuck-button"
          className="w-full inline-flex items-center justify-center gap-2.5 min-h-[50px] px-5 rounded-full bg-[#EFECE4] text-sm font-semibold text-[#111412] hover:bg-[#FAF7F0] active:scale-[0.99] transition-all shadow-sm touch-manipulation"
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
        onUpdateHabit={onUpdateHabit}
        onToggleArchiveHabit={onToggleArchiveHabit}
      />
    </div>
  );
}
