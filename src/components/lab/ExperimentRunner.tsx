import { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Plus, Sparkles, TimerReset } from 'lucide-react';
import {
  analyzeExperiment,
  extendExperimentSchedule,
  formatBlockLabel,
  generateExperimentSchedule,
  STARTER_TRIAL_PRESETS,
  type StarterTrialPreset,
  type TrialAnalysisMode,
} from '../../engine/experiments';
import type { SignalTier, StatGuardResult, WelchTwoSampleResult } from '../../engine/analytics';
import type { TrialPrefillConfig } from '../../engine/insights';
import type { DailyLog, Experiment, ExperimentTemplate, Pillar } from '../../types/models';
import { compareDateKeys } from '../../utils/dates';
import { PILLAR_INFO } from '../PillarBadge';

interface ExperimentRunnerProps {
  todayKey: string;
  experiments: Experiment[];
  logsByDate: Map<string, DailyLog>;
  prefill?: TrialPrefillConfig | null;
  onClearPrefill?: () => void;
  onSaveExperiment: (experiment: Experiment) => Promise<void>;
  onToggleAdherence: (experimentId: string, date: string) => Promise<void>;
  onPromoteToHabit: (experiment: Experiment) => Promise<void>;
}

const TEMPLATE_OPTIONS: ReadonlyArray<{ id: ExperimentTemplate; label: string; desc: string }> = [
  { id: 'baseline_intervention', label: 'Baseline → B', desc: 'First half A, second half B' },
  { id: 'ab_switchback', label: 'A/B Switchback', desc: 'Weekday & weekend balanced' },
  { id: 'two_factor', label: '2-Factor (A/B)', desc: 'None, A, B, and AB blocks' },
];

function signalTierLabel(tier: SignalTier): string {
  if (tier === 'clear_signal') return 'Clear Signal';
  if (tier === 'early_pattern') return 'Early Pattern';
  return 'Near Flat';
}

function formatPVal(p: number): string {
  if (p < 0.001) return 'p<0.001';
  return `p=${p.toFixed(3)}`;
}

function CompactWelchRow({
  label,
  test,
}: {
  label: string;
  test: StatGuardResult<WelchTwoSampleResult>;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-[#252A34] bg-[#0E1014] px-2.5 py-2 font-mono text-[11px] tabular-nums">
      <span className="text-[#CBD5E1] truncate">{label}</span>
      {test.status === 'ok' ? (
        <span className="text-[#F8FAFC] font-semibold whitespace-nowrap shrink-0">
          {test.delta >= 0 ? '▲ +' : '▼ '}
          {test.delta.toFixed(2)} ({formatPVal(test.pValueApprox)})
        </span>
      ) : (
        <span className="text-[#64748B] whitespace-nowrap shrink-0">Gathering n</span>
      )}
    </div>
  );
}

export function ExperimentRunner({
  todayKey,
  experiments,
  logsByDate,
  prefill,
  onClearPrefill,
  onSaveExperiment,
  onToggleAdherence,
  onPromoteToHabit,
}: ExperimentRunnerProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [targetPillar, setTargetPillar] = useState<Pillar>('mental');
  const [durationDays, setDurationDays] = useState<10 | 14 | 16>(14);
  const [template, setTemplate] = useState<ExperimentTemplate>('ab_switchback');
  const [leverALabel, setLeverALabel] = useState('Lever A');
  const [leverBLabel, setLeverBLabel] = useState('Lever B');
  const [modeByTrial, setModeByTrial] = useState<Record<string, TrialAnalysisMode>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setTitle(prefill.title);
    setHypothesis(prefill.hypothesis);
    setTargetPillar(prefill.targetPillar);
    setDurationDays(prefill.durationDays);
    setTemplate(prefill.template);
    if (prefill.leverALabel) setLeverALabel(prefill.leverALabel);
    if (prefill.leverBLabel) setLeverBLabel(prefill.leverBLabel);
    setComposerOpen(true);
    setFeedback(`Pre-filled "${prefill.title}" from your Action Playbook — adjust if needed and tap Start Trial.`);
    onClearPrefill?.();
  }, [prefill, onClearPrefill]);

  const sortedExperiments = useMemo(() => {
    const order = (s: Experiment['status']) => (s === 'active' ? 0 : s === 'completed' ? 1 : 2);
    return [...experiments].sort((a, b) => {
      if (order(a.status) !== order(b.status)) return order(a.status) - order(b.status);
      return b.createdAt - a.createdAt;
    });
  }, [experiments]);

  const applyPreset = (preset: StarterTrialPreset) => {
    setTitle(preset.title);
    setHypothesis(preset.hypothesis);
    setTargetPillar(preset.targetPillar);
    setDurationDays(preset.durationDays);
    setTemplate(preset.template);
    if (preset.leverALabel) setLeverALabel(preset.leverALabel);
    if (preset.leverBLabel) setLeverBLabel(preset.leverBLabel);
    setComposerOpen(true);
  };

  const handleCreateTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    setBusyId('creating');
    setFeedback(null);
    try {
      const schedule = generateExperimentSchedule(todayKey, durationDays, template, Date.now());
      const newTrial: Experiment = {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        hypothesis:
          hypothesis.trim() || `Testing whether "${cleanTitle}" lifts ${PILLAR_INFO[targetPillar].label}.`,
        template,
        targetPillar,
        startDate: todayKey,
        durationDays,
        schedule,
        adherence: {},
        status: 'active',
        createdAt: Date.now(),
        ...(template === 'two_factor'
          ? {
              leverALabel: leverALabel.trim() || 'Lever A',
              leverBLabel: leverBLabel.trim() || 'Lever B',
            }
          : {}),
      };

      await onSaveExperiment(newTrial);
      setTitle('');
      setHypothesis('');
      setComposerOpen(false);
      setFeedback(`Started "${newTrial.title}" (${durationDays}d ${template.replace('_', ' ')}). Today's block is now live on the Today tab.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleExtend = async (exp: Experiment) => {
    setBusyId(exp.id);
    setFeedback(null);
    try {
      const extended = extendExperimentSchedule(exp, 7, Date.now());
      await onSaveExperiment(extended);
      setFeedback(`Extended "${exp.title}" by +7 balanced days.`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePromote = async (exp: Experiment) => {
    setBusyId(exp.id);
    setFeedback(null);
    try {
      await onPromoteToHabit(exp);
      setFeedback(`Promoted "${exp.title}" to Daily Habits and marked trial completed.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (exp: Experiment) => {
    setBusyId(exp.id);
    setFeedback(null);
    try {
      await onSaveExperiment({ ...exp, status: 'archived' });
      setFeedback(`Archived "${exp.title}".`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="lab-trials-workspace">
      {/* Header + Starter Presets + Create Form */}
      <section
        aria-label="Create N-of-1 experiment"
        className="rounded-xl border border-[#252A34] bg-[#161920] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-[#F1F5F9]">N-of-1 Experiment Runner</h2>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              Test one lever cleanly with balanced blocks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            data-testid="toggle-new-trial-btn"
            className={`inline-flex items-center gap-1 min-h-[34px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              composerOpen
                ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                : 'border-[#333B4A] bg-[#0E1014] text-[#F1F5F9] hover:border-[#94A3B8]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{composerOpen ? 'Close' : 'New Trial'}</span>
          </button>
        </div>

        {/* 1-Tap Starter Templates */}
        <div className="space-y-1.5">
          <span className="block font-mono text-[10px] text-[#94A3B8]">
            1-Tap Starter Templates
          </span>
          <div className="flex flex-wrap gap-1.5">
            {STARTER_TRIAL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                data-testid={`starter-preset-${preset.id}`}
                className="min-h-[30px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-[#F1F5F9] hover:text-[#F1F5F9] transition-colors text-left"
              >
                + {preset.title}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <p
            role="status"
            data-testid="trials-feedback"
            className="rounded-lg border border-[#333B4A] bg-[#0E1014] px-3 py-2 text-xs text-[#CBD5E1]"
          >
            {feedback}
          </p>
        )}

        {/* Create New Trial Form */}
        {composerOpen && (
          <form
            onSubmit={handleCreateTrial}
            data-testid="new-trial-form"
            className="space-y-3 border-t border-[#252A34] pt-3"
          >
            <label className="block space-y-1">
              <span className="block font-mono text-[10px] text-[#94A3B8]">Trial Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Morning Sunlight Before Phone"
                data-testid="trial-title-input"
                className="w-full min-h-[36px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 text-xs text-[#F1F5F9] placeholder:text-[#64748B]"
              />
            </label>

            <label className="block space-y-1">
              <span className="block font-mono text-[10px] text-[#94A3B8]">Hypothesis</span>
              <input
                type="text"
                value={hypothesis}
                onChange={(e) => setHypothesis(e.target.value)}
                placeholder="What change do you expect to observe?"
                data-testid="trial-hypothesis-input"
                className="w-full min-h-[36px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2.5 text-xs text-[#F1F5F9] placeholder:text-[#64748B]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <span className="block font-mono text-[10px] text-[#94A3B8]">Target Pillar</span>
                <div className="grid grid-cols-3 gap-1 rounded-md border border-[#252A34] bg-[#0E1014] p-0.5">
                  {(['physical', 'mental', 'spiritual'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTargetPillar(p)}
                      aria-pressed={targetPillar === p}
                      className={`min-h-[30px] rounded font-mono text-[11px] font-semibold ${
                        targetPillar === p
                          ? 'bg-[#F1F5F9] text-[#0E1014]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {PILLAR_INFO[p].letter}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block font-mono text-[10px] text-[#94A3B8]">Duration</span>
                <div className="grid grid-cols-3 gap-1 rounded-md border border-[#252A34] bg-[#0E1014] p-0.5">
                  {([10, 14, 16] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDurationDays(d)}
                      aria-pressed={durationDays === d}
                      className={`min-h-[30px] rounded font-mono text-[11px] tabular-nums ${
                        durationDays === d
                          ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <span className="block font-mono text-[10px] text-[#94A3B8]">Design Template</span>
              <div className="grid grid-cols-3 gap-1.5">
                {TEMPLATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTemplate(opt.id)}
                    aria-pressed={template === opt.id}
                    className={`rounded-lg border p-2 text-left transition-colors ${
                      template === opt.id
                        ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                        : 'border-[#2D3340] bg-[#0E1014] text-[#CBD5E1] hover:border-[#64748B]'
                    }`}
                  >
                    <span className="block text-[11px] font-semibold leading-tight">
                      {opt.label}
                    </span>
                    <span
                      className={`mt-0.5 block text-[9px] leading-snug ${
                        template === opt.id ? 'text-[#334155]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {template === 'two_factor' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="block font-mono text-[10px] text-[#94A3B8]">Lever A Label</span>
                  <input
                    type="text"
                    value={leverALabel}
                    onChange={(e) => setLeverALabel(e.target.value)}
                    className="w-full min-h-[34px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2 text-xs text-[#F1F5F9]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block font-mono text-[10px] text-[#94A3B8]">Lever B Label</span>
                  <input
                    type="text"
                    value={leverBLabel}
                    onChange={(e) => setLeverBLabel(e.target.value)}
                    className="w-full min-h-[34px] rounded-md border border-[#2D3340] bg-[#0E1014] px-2 text-xs text-[#F1F5F9]"
                  />
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={busyId === 'creating' || !title.trim()}
              data-testid="start-trial-submit-btn"
              className="min-h-[40px] w-full rounded-lg border border-[#F1F5F9] bg-[#F1F5F9] px-4 text-xs font-semibold text-[#0E1014] hover:bg-white disabled:opacity-50"
            >
              Start Trial Today ({durationDays}d)
            </button>
          </form>
        )}
      </section>

      {/* Live & Completed Trials List */}
      {sortedExperiments.length === 0 ? (
        <div
          data-testid="trials-empty-state"
          className="rounded-xl border border-dashed border-[#333B4A] bg-[#161920] p-5 text-center space-y-1"
        >
          <p className="text-xs font-medium text-[#CBD5E1]">No N-of-1 trials yet</p>
          <p className="text-[11px] text-[#94A3B8]">
            Pick a 1-tap Starter Template above or load the 45-Day Demo Data to inspect a completed
            14-day switchback trial.
          </p>
        </div>
      ) : (
        sortedExperiments.map((exp) => {
          const mode: TrialAnalysisMode = modeByTrial[exp.id] ?? 'itt';
          const analysis = analyzeExperiment(exp, logsByDate, mode, todayKey);
          const progressPct =
            analysis.totalDays > 0
              ? Math.min(100, Math.round((analysis.elapsedDays / analysis.totalDays) * 100))
              : 0;
          const adherencePct = Math.round(analysis.adherenceRate * 100);
          const pillarInfo = PILLAR_INFO[exp.targetPillar];
          const PillarIcon = pillarInfo.icon;

          return (
            <section
              key={exp.id}
              data-testid={`trial-card-${exp.id}`}
              className="rounded-xl border border-[#252A34] bg-[#161920] overflow-hidden"
            >
              {/* Trial Header */}
              <div className="p-4 border-b border-[#252A34] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 rounded border border-[#2D3340] bg-[#0E1014] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#F1F5F9]">
                        <PillarIcon className="w-3 h-3 text-[#CBD5E1]" aria-hidden="true" />
                        <span>{pillarInfo.letter}</span>
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                          exp.status === 'active'
                            ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014] font-semibold'
                            : 'border-[#333B4A] bg-[#0E1014] text-[#94A3B8]'
                        }`}
                      >
                        {exp.status}
                      </span>
                      {exp.isDemo && (
                        <span className="font-mono text-[10px] text-[#64748B]">Demo</span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-[#F1F5F9]">{exp.title}</h3>
                  </div>

                  <span className="font-mono text-[11px] tabular-nums text-[#CBD5E1] whitespace-nowrap shrink-0">
                    Day {analysis.elapsedDays}/{analysis.totalDays}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[#94A3B8]">{exp.hypothesis}</p>

                {/* Progress Bar + Adherence */}
                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#94A3B8]">
                    <span>
                      Progress {progressPct}% · {analysis.loggedScheduledDays}/{analysis.totalDays}d
                      scored
                    </span>
                    <span className="text-[#E2E8F0]">Adherence {adherencePct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#0E1014] overflow-hidden border border-[#252A34]">
                    <div
                      className="h-full bg-[#F1F5F9] transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Calendar Mini-Strip */}
              <div className="px-4 py-3 border-b border-[#252A34] bg-[#12151B] space-y-2">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#94A3B8]">
                  <span className="truncate">Schedule · Tap cell to log</span>
                  <span className="text-[#E2E8F0] whitespace-nowrap shrink-0">
                    {exp.schedule[todayKey]
                      ? formatBlockLabel(exp.schedule[todayKey], exp)
                      : `Started ${exp.startDate}`}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {analysis.calendarStrip.map((day) => {
                    const isToday = day.date === todayKey;
                    const canToggle = exp.status === 'active' && compareDateKeys(day.date, todayKey) <= 0;
                    const blockShort = day.block === 'none' ? '0' : day.block;
                    const isTreatment = day.block === 'B' || day.block === 'AB';

                    return (
                      <button
                        key={day.date}
                        type="button"
                        disabled={!canToggle}
                        onClick={() => canToggle && void onToggleAdherence(exp.id, day.date)}
                        title={`${day.date} · Block ${day.block}${day.adherent ? ' · Followed' : ''}`}
                        className={`flex flex-col items-center justify-center rounded-md border py-1 font-mono text-[10px] tabular-nums transition-colors ${
                          isToday
                            ? 'border-[#FFFFFF] ring-1 ring-[#FFFFFF]'
                            : isTreatment
                              ? 'border-[#475569]'
                              : 'border-dashed border-[#333B4A]'
                        } ${
                          day.adherent
                            ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                            : day.isPastOrToday
                              ? 'bg-[#0E1014] text-[#CBD5E1]'
                              : 'bg-[#0E1014]/50 text-[#64748B]'
                        }`}
                      >
                        <span className="leading-none">{blockShort}</span>
                        <span className="mt-0.5 text-[9px] leading-none">
                          {day.adherent ? '✓' : day.score !== null ? day.score : '·'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ITT vs Per-Protocol Analysis */}
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#252A34] bg-[#0E1014] p-1">
                  <button
                    type="button"
                    onClick={() => setModeByTrial((m) => ({ ...m, [exp.id]: 'itt' }))}
                    aria-pressed={mode === 'itt'}
                    data-testid={`trial-mode-itt-${exp.id}`}
                    className={`min-h-[30px] rounded-md text-[11px] font-medium transition-colors ${
                      mode === 'itt'
                        ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Intent-to-Treat
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeByTrial((m) => ({ ...m, [exp.id]: 'per_protocol' }))}
                    aria-pressed={mode === 'per_protocol'}
                    data-testid={`trial-mode-pp-${exp.id}`}
                    className={`min-h-[30px] rounded-md text-[11px] font-medium transition-colors ${
                      mode === 'per_protocol'
                        ? 'bg-[#F1F5F9] text-[#0E1014] font-semibold'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    Per-Protocol
                  </button>
                </div>

                {exp.template === 'two_factor' &&
                analysis.factorATest &&
                analysis.factorBTest &&
                analysis.comboTest ? (
                  <div className="space-y-1.5">
                    <CompactWelchRow
                      label={`Main Effect · ${exp.leverALabel || 'Lever A'}`}
                      test={analysis.factorATest}
                    />
                    <CompactWelchRow
                      label={`Main Effect · ${exp.leverBLabel || 'Lever B'}`}
                      test={analysis.factorBTest}
                    />
                    <CompactWelchRow label="Combo (AB vs None)" test={analysis.comboTest} />
                  </div>
                ) : analysis.primaryTest.status === 'ok' ? (
                  <div
                    data-testid={`trial-stats-${exp.id}`}
                    className="rounded-lg border border-[#333B4A] bg-[#0E1014] p-3 space-y-1.5 font-mono tabular-nums"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F8FAFC]">
                        {analysis.primaryTest.delta >= 0 ? '▲ +' : '▼ '}
                        {analysis.primaryTest.delta.toFixed(2)} {pillarInfo.label} (B − A)
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          analysis.primaryTest.signalTier === 'clear_signal'
                            ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#0E1014]'
                            : 'border-[#333B4A] bg-[#161920] text-[#CBD5E1]'
                        }`}
                      >
                        {signalTierLabel(analysis.primaryTest.signalTier)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A3B8]">
                      Block B {analysis.primaryTest.meanA.toFixed(2)} (n={analysis.primaryTest.nA})
                      vs Block A {analysis.primaryTest.meanB.toFixed(2)} (n=
                      {analysis.primaryTest.nB}) · {formatPVal(analysis.primaryTest.pValueApprox)}{' '}
                      · d={analysis.primaryTest.cohensD.toFixed(2)}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#333B4A] bg-[#0E1014] p-3 text-xs text-[#94A3B8]">
                    {analysis.primaryTest.reason}
                  </div>
                )}

                {/* Verdict Actions */}
                {exp.status !== 'archived' && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={busyId === exp.id}
                      onClick={() => void handlePromote(exp)}
                      data-testid={`trial-promote-${exp.id}`}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[#F1F5F9] bg-[#F1F5F9] px-2 text-[11px] font-semibold text-[#0E1014] hover:bg-white disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">Promote</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyId === exp.id}
                      onClick={() => void handleExtend(exp)}
                      data-testid={`trial-extend-${exp.id}`}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[#333B4A] bg-[#0E1014] px-2 text-[11px] font-medium text-[#E2E8F0] hover:border-[#94A3B8] disabled:opacity-50"
                    >
                      <TimerReset className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">+7 Days</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyId === exp.id}
                      onClick={() => void handleArchive(exp)}
                      data-testid={`trial-archive-${exp.id}`}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[#2D3340] bg-[#0E1014] px-2 text-[11px] font-medium text-[#94A3B8] hover:border-[#94A3B8] hover:text-[#F1F5F9] disabled:opacity-50"
                    >
                      <Archive className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">Archive</span>
                    </button>
                  </div>
                )}

                {exp.status === 'archived' && (
                  <p className="inline-flex items-center gap-1 font-mono text-[10px] text-[#64748B]">
                    <Check className="w-3 h-3" aria-hidden="true" />
                    Archived trial preserved in local history
                  </p>
                )}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
