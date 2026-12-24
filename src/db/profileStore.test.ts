import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getVisibleContextChips,
  isValidCampName,
  normalizeContextChip,
  sanitizeCustomChipsPrefs,
  validateCompassOnboardingStep,
  validateHabitsPersonalization,
  validateJournalOnboardingStep,
} from './profileStore';

test('isValidCampName rejects blank, single-char, and generic default Terracast names', () => {
  assert.equal(isValidCampName(''), false);
  assert.equal(isValidCampName('   '), false);
  assert.equal(isValidCampName('A'), false);
  assert.equal(isValidCampName('Terracast'), false);
  assert.equal(isValidCampName('  terracast  '), false);
  assert.equal(isValidCampName('Pine Hollow'), true);
  assert.equal(isValidCampName('Mossy Cove'), true);
});

test('normalizeContextChip and getVisibleContextChips persist custom chips and hide muted starters cleanly', () => {
  assert.equal(normalizeContextChip('  Morning Sun! '), 'morning-sun');
  const prefs = sanitizeCustomChipsPrefs({
    customChips: ['Morning Sun', 'deep-read', 'calm', 'morning-sun'],
    hiddenStarterChips: ['rushed', 'not-a-starter'],
  });
  assert.deepEqual(prefs.customChips, ['morning-sun', 'deep-read']);
  assert.deepEqual(prefs.hiddenStarterChips, ['rushed']);

  const visible = getVisibleContextChips(prefs, ['early-wind-down']);
  assert.equal(visible.includes('rushed'), false);
  assert.equal(visible.includes('morning-sun'), true);
  assert.equal(visible.includes('deep-read'), true);
  assert.equal(visible.includes('early-wind-down'), true);
});

test('validateHabitsPersonalization requires 3-7 active habits and at least 1 personalized habit per pillar', () => {
  const unedited = [
    { id: '1', label: 'Sleep Window', pillar: 'physical' as const, active: true, customized: false },
    { id: '2', label: 'Deep Focus Block', pillar: 'mental' as const, active: true, customized: false },
    { id: '3', label: 'Stillness', pillar: 'spiritual' as const, active: true, customized: false },
  ];
  assert.equal(validateHabitsPersonalization(unedited).valid, false);

  const partial = unedited.map((h, i) => (i < 2 ? { ...h, customized: true } : h));
  const partialRes = validateHabitsPersonalization(partial);
  assert.equal(partialRes.valid, false);
  assert.deepEqual(partialRes.missingPillars, ['spiritual']);

  const allThree = unedited.map((h) => ({ ...h, customized: true }));
  assert.equal(validateHabitsPersonalization(allThree).valid, true);
});

test('validateJournalOnboardingStep and validateCompassOnboardingStep enforce minimum personalization gates', () => {
  assert.equal(
    validateJournalOnboardingStep({ customChipsCount: 1, intentionText: 'Stay steady' }).valid,
    false
  );
  assert.equal(
    validateJournalOnboardingStep({ customChipsCount: 2, intentionText: '' }).valid,
    false
  );
  assert.equal(
    validateJournalOnboardingStep({ customChipsCount: 2, intentionText: 'Protect morning focus' }).valid,
    true
  );

  assert.equal(
    validateCompassOnboardingStep({ title: 'Trail Strength', targetReps: 12, sparks: ['Put shoes on'] }).valid,
    false
  );
  assert.equal(
    validateCompassOnboardingStep({
      title: 'Trail Strength',
      targetReps: 12,
      sparks: ['Put shoes on', 'Do 5 squats'],
    }).valid,
    true
  );
});
