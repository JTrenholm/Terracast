import type {
  CompanionBondTierInfo,
  CompanionProfile,
  CompanionSpecies,
  HabitInputType,
  HabitTargetDirection,
  Pillar,
} from '../types/models';

export const USER_PROFILE_STORAGE_KEY = 'terracast_profile_v1';
export const CUSTOM_CHIPS_STORAGE_KEY = 'terracast_custom_chips_v1';

export const CAMP_NAME_PLACEHOLDERS = ['Pine Hollow', 'Cedar Camp', 'Mossy Cove'] as const;
export const COMPANION_NAME_PLACEHOLDERS = ['Pip', 'Milo', 'Bramble'] as const;

export const COMPANION_SPECIES_OPTIONS: ReadonlyArray<{
  id: CompanionSpecies;
  label: string;
  tagline: string;
}> = [
  { id: 'fox', label: 'Fox', tagline: 'Hearth-sitter · bright tail' },
  { id: 'cat', label: 'Cat', tagline: 'Lantern-watcher · curled paws' },
  { id: 'owl', label: 'Owl', tagline: 'Twilight glider · steady gaze' },
  { id: 'sprout', label: 'Moss Sprout', tagline: 'Dew-leaf spirit · gentle hop' },
] as const;

const VALID_SPECIES = new Set<CompanionSpecies>(['fox', 'cat', 'owl', 'sprout']);

export const COMPANION_BOND_LEVELS: ReadonlyArray<{
  id: CompanionBondTierInfo['id'];
  label: string;
  minPoints: number;
  description: string;
}> = [
  {
    id: 'shy_visitor',
    label: 'Shy Visitor',
    minPoints: 0,
    description: 'Settling into the quiet warmth of your camp.',
  },
  {
    id: 'camp_buddy',
    label: 'Camp Buddy',
    minPoints: 15,
    description: 'Trots along the path to greet your daily check-ins.',
  },
  {
    id: 'loyal_keeper',
    label: 'Loyal Keeper',
    minPoints: 50,
    description: 'Knows every stone in the dome and watches the hearth.',
  },
  {
    id: 'kindred_spirit',
    label: 'Kindred Spirit',
    minPoints: 120,
    description: 'Deeply woven into your camp’s calm, steady rhythm.',
  },
] as const;

export const STARTER_CONTEXT_CHIPS = [
  'well-rested',
  'rushed',
  'outside',
  'heavy-lift',
  'calm',
  'focused',
  'low-energy',
  'connected',
  'scrolling',
  'late-night',
] as const;

export interface UserProfile {
  campName: string;
  onboardingComplete: boolean;
  preferredGrayscale: boolean;
  companion: CompanionProfile;
}

export interface CustomChipsPrefs {
  customChips: string[];
  hiddenStarterChips: string[];
}

export function createDefaultCompanionProfile(): CompanionProfile {
  return {
    name: 'Pip',
    species: 'fox',
    bondPoints: 0,
  };
}

export function createDefaultUserProfile(): UserProfile {
  return {
    campName: '',
    onboardingComplete: false,
    preferredGrayscale: false,
    companion: createDefaultCompanionProfile(),
  };
}

export function createDefaultCustomChipsPrefs(): CustomChipsPrefs {
  return {
    customChips: [],
    hiddenStarterChips: [],
  };
}

export function isValidCampName(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 32) return false;
  if (trimmed.toLowerCase() === 'terracast') return false;
  return true;
}

export function isValidCompanionName(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length >= 1 && trimmed.length <= 20;
}

export function sanitizeCompanionProfile(raw: unknown): CompanionProfile {
  const fallback = createDefaultCompanionProfile();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const rawName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 20) : '';
  const name = rawName.length > 0 ? rawName : fallback.name;
  const rawSpecies = typeof obj.species === 'string' ? (obj.species as CompanionSpecies) : fallback.species;
  const species: CompanionSpecies = VALID_SPECIES.has(rawSpecies) ? rawSpecies : fallback.species;
  const rawBond = typeof obj.bondPoints === 'number' && Number.isFinite(obj.bondPoints) ? obj.bondPoints : 0;
  const bondPoints = Math.max(0, Math.floor(rawBond));
  return { name, species, bondPoints };
}

export function getCompanionBondTier(bondPoints: number): CompanionBondTierInfo {
  const pts = Number.isFinite(bondPoints) ? Math.max(0, Math.floor(bondPoints)) : 0;
  let current = COMPANION_BOND_LEVELS[0];
  let next: (typeof COMPANION_BOND_LEVELS)[number] | null = COMPANION_BOND_LEVELS[1] ?? null;

  for (let i = 0; i < COMPANION_BOND_LEVELS.length; i += 1) {
    if (pts >= COMPANION_BOND_LEVELS[i].minPoints) {
      current = COMPANION_BOND_LEVELS[i];
      next = COMPANION_BOND_LEVELS[i + 1] ?? null;
    }
  }

  let progressRatio = 1;
  if (next) {
    const span = next.minPoints - current.minPoints;
    progressRatio = span > 0 ? Math.min(1, Math.max(0, (pts - current.minPoints) / span)) : 1;
  }

  return {
    id: current.id,
    label: current.label,
    minPoints: current.minPoints,
    nextPoints: next ? next.minPoints : null,
    progressRatio,
    description: current.description,
  };
}

export function normalizeContextChip(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
}

export function sanitizeUserProfile(raw: unknown): UserProfile {
  const defaults = createDefaultUserProfile();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const campName = typeof obj.campName === 'string' ? obj.campName.trim().slice(0, 32) : '';
  return {
    campName,
    onboardingComplete: Boolean(obj.onboardingComplete),
    preferredGrayscale: Boolean(obj.preferredGrayscale),
    companion: sanitizeCompanionProfile(obj.companion),
  };
}

export function loadUserProfile(): UserProfile {
  if (typeof window === 'undefined') return createDefaultUserProfile();
  try {
    const raw = window.localStorage.getItem(USER_PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultUserProfile();
    return sanitizeUserProfile(JSON.parse(raw));
  } catch {
    return createDefaultUserProfile();
  }
}

export function saveUserProfile(profile: UserProfile): UserProfile {
  const sanitized = sanitizeUserProfile(profile);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(USER_PROFILE_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

export function sanitizeCustomChipsPrefs(raw: unknown): CustomChipsPrefs {
  const defaults = createDefaultCustomChipsPrefs();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const starterSet = new Set<string>(STARTER_CONTEXT_CHIPS);
  const customSeen = new Set<string>();
  const customChips: string[] = [];

  if (Array.isArray(obj.customChips)) {
    for (const item of obj.customChips) {
      if (typeof item !== 'string') continue;
      const clean = normalizeContextChip(item);
      if (clean && !starterSet.has(clean) && !customSeen.has(clean)) {
        customSeen.add(clean);
        customChips.push(clean);
      }
    }
  }

  const hiddenSeen = new Set<string>();
  const hiddenStarterChips: string[] = [];
  if (Array.isArray(obj.hiddenStarterChips)) {
    for (const item of obj.hiddenStarterChips) {
      if (typeof item !== 'string') continue;
      const clean = normalizeContextChip(item);
      if (clean && starterSet.has(clean) && !hiddenSeen.has(clean)) {
        hiddenSeen.add(clean);
        hiddenStarterChips.push(clean);
      }
    }
  }

  return { customChips, hiddenStarterChips };
}

export function loadCustomChipsPrefs(): CustomChipsPrefs {
  if (typeof window === 'undefined') return createDefaultCustomChipsPrefs();
  try {
    const raw = window.localStorage.getItem(CUSTOM_CHIPS_STORAGE_KEY);
    if (!raw) return createDefaultCustomChipsPrefs();
    return sanitizeCustomChipsPrefs(JSON.parse(raw));
  } catch {
    return createDefaultCustomChipsPrefs();
  }
}

export function saveCustomChipsPrefs(prefs: CustomChipsPrefs): CustomChipsPrefs {
  const sanitized = sanitizeCustomChipsPrefs(prefs);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_CHIPS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

export function getVisibleContextChips(
  prefs: CustomChipsPrefs,
  logContextTags: string[] = []
): string[] {
  const hiddenSet = new Set(prefs.hiddenStarterChips);
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const starter of STARTER_CONTEXT_CHIPS) {
    if (!hiddenSet.has(starter) && !seen.has(starter)) {
      seen.add(starter);
      ordered.push(starter);
    }
  }
  for (const custom of prefs.customChips) {
    if (!seen.has(custom)) {
      seen.add(custom);
      ordered.push(custom);
    }
  }
  // Keep any tag already logged on the current day visible even if it was hidden/legacy
  for (const tag of logContextTags) {
    if (!seen.has(tag)) {
      seen.add(tag);
      ordered.push(tag);
    }
  }

  return ordered;
}

// --- Pure Onboarding Step Validation Helpers ---

export interface OnboardingHabitDraft {
  id: string;
  label: string;
  pillar: Pillar;
  active: boolean;
  customized: boolean;
  isNew?: boolean;
  inputType?: HabitInputType;
  unit?: string;
  targetValue?: number | string;
  targetDirection?: HabitTargetDirection;
}

export function validateHabitsPersonalization(drafts: OnboardingHabitDraft[]): {
  valid: boolean;
  activeCount: number;
  customizedCount: number;
  missingPillars: Pillar[];
  message: string;
} {
  const active = drafts.filter((d) => d.active && d.label.trim().length > 0);
  const customized = active.filter((d) => d.customized);
  const pillars: Pillar[] = ['physical', 'mental', 'spiritual'];
  const missingPillars = pillars.filter(
    (p) => !active.some((d) => d.pillar === p && d.customized)
  );

  const countOk = active.length >= 3 && active.length <= 7;
  const customizedOk = customized.length >= 3 && missingPillars.length === 0;
  const valid = countOk && customizedOk;

  let message = 'All 3 pillars personalized and ready.';
  if (!countOk) {
    message = 'Keep 3 to 7 active habits so your daily list stays realistic.';
  } else if (missingPillars.length > 0) {
    message = `Personalize at least 1 habit in each pillar (remaining: ${missingPillars
      .map((p) => p[0].toUpperCase() + p.slice(1))
      .join(', ')}).`;
  } else if (customized.length < 3) {
    message = `Customize at least ${3 - customized.length} more habit${3 - customized.length === 1 ? '' : 's'}.`;
  }

  return {
    valid,
    activeCount: active.length,
    customizedCount: customized.length,
    missingPillars,
    message,
  };
}

export function validateJournalOnboardingStep(params: {
  customChipsCount: number;
  intentionText: string;
}): { valid: boolean; message: string } {
  const needChips = Math.max(0, 2 - params.customChipsCount);
  const hasIntention = params.intentionText.trim().length >= 3;
  if (needChips > 0 && !hasIntention) {
    return {
      valid: false,
      message: `Add ${needChips} custom chip${needChips === 1 ? '' : 's'} and write a 1-line Day 1 intention.`,
    };
  }
  if (needChips > 0) {
    return {
      valid: false,
      message: `Create ${needChips} more custom context chip${needChips === 1 ? '' : 's'} tailored to your life.`,
    };
  }
  if (!hasIntention) {
    return {
      valid: false,
      message: 'Write a short 1-line Day 1 intention to anchor your journal.',
    };
  }
  return { valid: true, message: 'Custom chips & Day 1 intention ready.' };
}

export function validateCompassOnboardingStep(params: {
  title: string;
  targetReps: number;
  sparks: string[];
}): { valid: boolean; message: string } {
  const hasTitle = params.title.trim().length >= 2;
  const validReps = Number.isFinite(params.targetReps) && params.targetReps >= 1 && params.targetReps <= 31;
  const cleanSparks = params.sparks.map((s) => s.trim()).filter((s) => s.length >= 2);

  if (!hasTitle) {
    return { valid: false, message: 'Name your first monthly 1% goal.' };
  }
  if (!validReps) {
    return { valid: false, message: 'Pick a target between 1 and 31 monthly reps.' };
  }
  if (cleanSparks.length < 2) {
    return {
      valid: false,
      message: `Add at least ${2 - cleanSparks.length} more 2-minute Spark action${2 - cleanSparks.length === 1 ? '' : 's'}.`,
    };
  }
  return { valid: true, message: 'First Monthly Arc & Spark Pool ready.' };
}
