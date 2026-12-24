import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSandboxTerrariumState,
  createDefaultSandboxConfig,
  runSelfDiagnostics,
} from './diagnostics';

test('runSelfDiagnostics passes all 8 pure isolated checks', () => {
  const report = runSelfDiagnostics();
  assert.equal(report.totalCount, 8);
  assert.equal(report.passedCount, 8, `Failed checks: ${report.checks.filter((c) => !c.passed).map((c) => `${c.id}: ${c.summary}`).join('; ')}`);
  assert.equal(report.allPassed, true);
  assert.equal(report.checks.length, 8);
});

test('buildSandboxTerrariumState generates valid non-destructive states for all tiers, seasons, decay, and weather presets', () => {
  const base = createDefaultSandboxConfig();

  const evergreenWinter = buildSandboxTerrariumState(
    {
      ...base,
      enabled: true,
      tierPreset: 'evergreen3',
      decayPreset: 'pristine',
      seasonOverride: 'winter',
      weatherPreset: 'radiant_night',
    },
    '2026-07-15'
  );
  assert.equal(evergreenWinter.growth.tier, 5);
  assert.equal(evergreenWinter.growth.evergreenRank, 3);
  assert.equal(evergreenWinter.evolution.season, 'winter');
  assert.equal(evergreenWinter.evolution.daylightPhase, 'night');
  assert.equal(evergreenWinter.weather.atmosphereMode, 'radiant');

  const ruinsStorm = buildSandboxTerrariumState(
    {
      ...base,
      enabled: true,
      tierPreset: 'tier4',
      decayPreset: 'ruins',
      seasonOverride: 'autumn',
      weatherPreset: 'storm',
    },
    '2026-07-15'
  );
  assert.equal(ruinsStorm.growth.tier, 4);
  assert.equal(ruinsStorm.evolution.decay.stage, 'ruins');
  assert.equal(ruinsStorm.evolution.decay.decayLevel, 1.0);
  assert.equal(ruinsStorm.evolution.season, 'autumn');
  assert.equal(ruinsStorm.weather.skyCondition, 'storm');
  assert.match(ruinsStorm.weather.campDispatch, /vines|moss|reclaimed/i);

  const restoringClear = buildSandboxTerrariumState(
    {
      ...base,
      enabled: true,
      tierPreset: 'tier2',
      decayPreset: 'restoring',
      seasonOverride: 'spring',
      weatherPreset: 'clear',
    },
    '2026-07-15'
  );
  assert.equal(restoringClear.growth.tier, 2);
  assert.equal(restoringClear.evolution.decay.stage, 'restoring');
  assert.equal(restoringClear.evolution.decay.isRestoring, true);
  assert.match(restoringClear.weather.campDispatch, /restoring|sweeping/i);
});
