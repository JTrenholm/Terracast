import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveWeatherState } from './vitality';
import { LANDMARKS, TerrariumSim } from './terrariumSim';

function weatherFor(physical: number, mental: number, spiritual: number, tier: number) {
  return deriveWeatherState(
    {
      physical,
      mental,
      spiritual,
      overall: Math.round(((physical + mental + spiritual) / 3) * 10) / 10,
      loggedDaysCount: 3,
    },
    null,
    tier
  );
}

test('TerrariumSim scales resident and animal population permanently across city tiers', () => {
  const sim = new TerrariumSim(0, 101);
  assert.deepEqual(sim.getPopulationSummary(), { residents: 1, animals: 1 });

  sim.syncTier(1);
  assert.deepEqual(sim.getPopulationSummary(), { residents: 2, animals: 2 });

  sim.syncTier(2);
  assert.deepEqual(sim.getPopulationSummary(), { residents: 3, animals: 2 });

  sim.syncTier(3);
  assert.deepEqual(sim.getPopulationSummary(), { residents: 4, animals: 3 });

  sim.syncTier(4);
  assert.deepEqual(sim.getPopulationSummary(), { residents: 5, animals: 4 });

  sim.syncTier(5);
  assert.deepEqual(sim.getPopulationSummary(), { residents: 5, animals: 4 });
});

test('TerrariumSim clamps huge delta-times so tab switches never teleport entities', () => {
  const sim = new TerrariumSim(3, 202);
  const clearWeather = weatherFor(4.5, 4.5, 3.2, 3);
  const startX = sim.villagers[0].x;

  // Simulate a 60-second background tab switch in a single frame
  sim.step(60, clearWeather, 3);

  const deltaX = Math.abs(sim.villagers[0].x - startX);
  assert.ok(deltaX <= 2.5, `Expected clamped move <= 2.5px, got ${deltaX}`);
  for (const v of sim.villagers) {
    assert.ok(v.x >= LANDMARKS.walkMinX - 2 && v.x <= LANDMARKS.walkMaxX + 2);
  }
});

test('TerrariumSim reacts to drizzle and storm with umbrellas, sheltering indoors, animal cover, and rain splashes', () => {
  const sim = new TerrariumSim(3, 303);
  const drizzleWeather = weatherFor(3.2, 2.2, 3.0, 3);

  for (let i = 0; i < 160; i += 1) {
    sim.step(0.05, drizzleWeather, 3);
  }

  assert.ok(sim.getUmbrellaCount() >= 2, 'Expected villagers to pop open umbrellas in drizzle');
  assert.ok(sim.getIndoorsCount() >= 1, 'Expected at least 1 villager to shelter indoors');
  assert.ok(
    sim.animals.every((a) => a.state === 'sheltering'),
    'Expected fox and birds to shelter under cover during drizzle'
  );
  assert.ok(sim.splashes.length > 0, 'Expected rain splash particles on cobblestones/pond');

  // Shift to clear & thriving -> everyone emerges outdoors without umbrellas
  const clearThriving = weatherFor(4.6, 4.6, 3.2, 3);
  for (let i = 0; i < 40; i += 1) {
    sim.step(0.05, clearThriving, 3);
  }
  assert.equal(sim.getUmbrellaCount(), 0);
  assert.equal(sim.getIndoorsCount(), 0);
});

test('TerrariumSim gathers villagers by the lit campfire in radiant twilight and spawns resting wisps in low physical', () => {
  const sim = new TerrariumSim(4, 404);
  const radiant = weatherFor(3.5, 4.2, 4.6, 4);
  assert.equal(sim.isCampfireLit(radiant), true);

  for (let i = 0; i < 100; i += 1) {
    sim.step(0.05, radiant, 4);
  }
  const campfireCount = sim.villagers.filter((v) => v.state === 'campfire').length;
  assert.ok(campfireCount >= 2, `Expected >=2 villagers around campfire, got ${campfireCount}`);

  // Shift to resting Physical -> cozy indoors + rising zzz/tea wisps
  const resting = weatherFor(2.0, 3.2, 3.0, 4);
  for (let i = 0; i < 120; i += 1) {
    sim.step(0.05, resting, 4);
  }
  assert.ok(sim.getIndoorsCount() >= 2, 'Expected residents to rest cozily indoors');
  assert.ok(sim.restingWisps.length > 0, 'Expected rising zzz/tea steam wisps in resting mode');
});

test('TerrariumSim handleTap spawns tap ripple and triggers villager/bird emote reaction', () => {
  const sim = new TerrariumSim(2, 505);
  const clear = weatherFor(4.2, 4.2, 3.2, 2);
  sim.step(0.05, clear, 2);

  const target = sim.villagers[0];
  const reaction = sim.handleTap(target.x, target.y - 2, clear);
  assert.equal(sim.tapEffects.length, 1);
  assert.equal(reaction.hitZone, 'villager');
  assert.equal(reaction.hitEntity, 'villager');
  assert.ok(target.emote !== null);
});

test('TerrariumSim hydrology fills puddles in storm, triggers post-rain blooms when clear, and splashes on footsteps', async () => {
  const { getPuddleHalfWidth, PUDDLE_BASINS } = await import('./terrariumSim');
  const sim = new TerrariumSim(3, 606, 0.1);
  const storm = weatherFor(3.0, 1.4, 3.0, 3);
  const clear = weatherFor(4.2, 4.4, 3.2, 3);

  assert.equal(getPuddleHalfWidth(PUDDLE_BASINS[1], 0.2), 0);

  // Run storm long enough to fill puddles past 0.65
  for (let i = 0; i < 200; i += 1) {
    sim.step(0.05, storm, 3);
  }
  assert.ok(sim.groundMoisture >= 0.65, `Expected moisture >= 0.65, got ${sim.groundMoisture}`);
  assert.equal(getPuddleHalfWidth(PUDDLE_BASINS[1], sim.groundMoisture), PUDDLE_BASINS[1].maxHalfW);
  assert.equal(sim.hasPostRainBlooms(storm), false);

  // Switch to clear skies -> post-rain blooms sprout while moisture stays >= 0.4!
  sim.step(0.05, clear, 3);
  assert.equal(sim.hasPostRainBlooms(clear), true);

  // Walk villager straight through puddle basin 1 (x = 65) -> footstep splash spawns
  sim.splashes = [];
  sim.villagers[0].indoors = false;
  sim.villagers[0].state = 'walking';
  sim.villagers[0].x = 63;
  sim.villagers[0].targetX = 69;
  sim.villagers[0].puddleSplashCooldown = 0;
  for (let i = 0; i < 12; i += 1) {
    sim.step(0.05, clear, 3);
  }
  assert.ok(
    sim.splashes.some((s) => s.isFootstep),
    'Expected villager stepping through rain pool to kick up footstep water droplets'
  );
});

test('TerrariumSim zone-specific taps trigger pond fish leap, puddle ripples, campfire sparks, chimney smoke, and sky breeze/fireflies', async () => {
  const { getGroundY, LANDMARKS } = await import('./terrariumSim');
  const sim = new TerrariumSim(4, 707, 0.72);
  const radiant = weatherFor(4.5, 4.5, 4.6, 4);
  const daylight = weatherFor(4.2, 4.4, 3.0, 4);

  // Move villagers away from test tap targets so zones resolve cleanly
  sim.villagers.forEach((v) => {
    v.x = 34;
    v.indoors = false;
  });
  sim.animals.forEach((a) => {
    a.x = 34;
    a.y = 66;
  });

  // 1. Pond tap -> leaping pixel fish
  const pondY = getGroundY(LANDMARKS.pondCenterX);
  const pondRes = sim.handleTap(LANDMARKS.pondCenterX, pondY, daylight);
  assert.equal(pondRes.hitZone, 'pond');
  assert.equal(sim.leapingFish.length, 1);

  // 2. Active rain puddle tap -> ripple
  const puddleRes = sim.handleTap(88, getGroundY(88), daylight);
  assert.equal(puddleRes.hitZone, 'puddle');

  // 3. Campfire tap -> hearth sparks + lantern pulse
  const fireRes = sim.handleTap(LANDMARKS.campfireX, getGroundY(LANDMARKS.campfireX) - 2, radiant);
  assert.equal(fireRes.hitZone, 'campfire');
  assert.ok(sim.hearthSparks.length >= 4);
  assert.ok(sim.lanternPulseTimer > 0);

  // 4. Timber cabin tap -> chimney smoke ring
  const cabinRes = sim.handleTap(80, getGroundY(80) - 8, daylight);
  assert.equal(cabinRes.hitZone, 'building');
  assert.equal(sim.chimneyPuffs.length, 1);

  // 5. Open sky tap in radiant twilight -> draws fireflies for 2s
  const skyRadiantRes = sim.handleTap(90, 24, radiant);
  assert.equal(skyRadiantRes.hitZone, 'sky');
  assert.ok(sim.fireflyAttract !== null && sim.fireflyAttract.timer === 2.0);

  // 6. Open sky tap in calm daylight -> localized breeze ripple
  const skyBreezeRes = sim.handleTap(90, 24, daylight);
  assert.equal(skyBreezeRes.hitZone, 'sky');
  assert.ok(sim.breezeRipple !== null);
});

test('TerrariumSim smoothly interpolates VisualBlendState instead of hard-snapping on weather/decay shifts', async () => {
  const { buildSandboxTerrariumState, createDefaultSandboxConfig } = await import('./diagnostics');
  const clearState = buildSandboxTerrariumState(
    { ...createDefaultSandboxConfig(), weatherPreset: 'clear', decayPreset: 'pristine' },
    '2026-07-15'
  );
  const stormRuinsState = buildSandboxTerrariumState(
    { ...createDefaultSandboxConfig(), weatherPreset: 'storm', decayPreset: 'ruins' },
    '2026-07-15'
  );

  const sim = new TerrariumSim(5, 808);
  // First step initializes blend toward clear/pristine
  sim.step(0.05, clearState.weather, 5, clearState.evolution, 0);
  const rainBefore = sim.blend.rainIntensity;
  const decayBefore = sim.blend.decayVisual;
  assert.ok(rainBefore < 0.1);
  assert.ok(decayBefore < 0.1);

  // Switch abruptly to storm + ruins -> single 0.05s frame must blend smoothly (not jump straight to 1.0)
  sim.step(0.05, stormRuinsState.weather, 5, stormRuinsState.evolution, 0);
  assert.ok(sim.blend.rainIntensity > rainBefore && sim.blend.rainIntensity < 0.5);
  assert.ok(sim.blend.decayVisual > decayBefore && sim.blend.decayVisual < 0.5);

  // After ~3 seconds of stepping, blend converges near 1.0
  for (let i = 0; i < 60; i += 1) {
    sim.step(0.05, stormRuinsState.weather, 5, stormRuinsState.evolution, 0);
  }
  assert.ok(sim.blend.rainIntensity > 0.85);
  assert.ok(sim.blend.decayVisual > 0.85);
});

test('TerrariumSim triggerCheckInPulse spawns rising sparks and perks up nearby villager', () => {
  const sim = new TerrariumSim(3, 909);
  const clear = weatherFor(4.2, 4.2, 3.2, 3);
  sim.step(0.05, clear, 3);

  sim.triggerCheckInPulse('physical');
  assert.ok(sim.checkInSparks.length >= 6);
  assert.ok(sim.checkInSparks.every((s) => s.pillar === 'physical'));
  assert.ok(sim.villagers.some((v) => v.emote !== null && v.emoteTimer > 0));

  sim.triggerCheckInPulse('spiritual');
  assert.ok(sim.lanternPulseTimer > 0);
});

test('TerrariumSim supports Evergreen Rank 4 wildlife and reversible ruins/restoration camp behaviors', async () => {
  const { buildSandboxTerrariumState, createDefaultSandboxConfig } = await import('./diagnostics');
  const sim = new TerrariumSim(5, 1001, 0.2, 4);
  assert.ok(sim.animals.some((a) => a.id === 'a-orchard-bird'), 'Expected Rank 2+ extra orchard songbird');
  assert.ok(sim.animals.some((a) => a.kind === 'deer'), 'Expected Rank 4+ woodland deer');

  const ruinsState = buildSandboxTerrariumState(
    { ...createDefaultSandboxConfig(), decayPreset: 'ruins', weatherPreset: 'clear' },
    '2026-07-15'
  );
  assert.equal(sim.isCampfireLit(ruinsState.weather, ruinsState.evolution.decay), false);

  const restoringState = buildSandboxTerrariumState(
    { ...createDefaultSandboxConfig(), decayPreset: 'restoring', weatherPreset: 'clear' },
    '2026-07-15'
  );
  for (let i = 0; i < 80; i += 1) {
    sim.step(0.05, restoringState.weather, 5, restoringState.evolution, 4);
  }
  const restoringCount = sim.villagers.filter((v) => v.state === 'restoring').length;
  assert.ok(restoringCount >= 1, `Expected restoring villagers sweeping overgrowth, got ${restoringCount}`);
  assert.ok(sim.repairSparks.length > 0, 'Expected bright repair sparks during active restoration');
});

