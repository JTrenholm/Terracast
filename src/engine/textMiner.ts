import type { DailyLog, JournalEntry, Pillar } from '../types/models';
import { compareDateKeys } from '../utils/dates';
import { getLogMetricScore, type SignalTier, welchTStatAndConfidence } from './analytics';
import { isValidPillarScore } from './vitality';

export interface SignalEvidenceItem {
  date: string;
  physical: number | null;
  mental: number | null;
  spiritual: number | null;
  snippet: string;
  matchedTerms: string[];
  source: 'journal' | 'context_tag' | 'both';
}

export interface TextSignal {
  token: string;
  label: string;
  kind: 'journal' | 'context_tag' | 'combined';
  delta: number; // overall vitality lift
  pillarDeltas: Record<Pillar, number | null>;
  meanPresent: number;
  meanAbsent: number;
  nPresent: number;
  nAbsent: number;
  effectSizeD: number;
  signalTier: SignalTier;
  matchingDates: string[];
  evidence: SignalEvidenceItem[];
}

export interface TextMiningResult {
  energizers: TextSignal[];
  drainers: TextSignal[];
  analyzedDays: number;
  daysWithJournalOrTags: number;
}

const CONTRACTION_RULES: ReadonlyArray<[RegExp, string]> = [
  [/\bdidn't\b/g, 'did not'],
  [/\bdon't\b/g, 'do not'],
  [/\bdoesn't\b/g, 'does not'],
  [/\bcan't\b/g, 'can not'],
  [/\bcannot\b/g, 'can not'],
  [/\bcouldn't\b/g, 'could not'],
  [/\bwon't\b/g, 'will not'],
  [/\bwouldn't\b/g, 'would not'],
  [/\bwasn't\b/g, 'was not'],
  [/\bweren't\b/g, 'were not'],
  [/\bhaven't\b/g, 'have not'],
  [/\bhasn't\b/g, 'has not'],
  [/\bisn't\b/g, 'is not'],
  [/\baren't\b/g, 'are not'],
  [/\bbarely\b/g, 'not'],
  [/\bhardly\b/g, 'not'],
  [/\bskipped\b/g, 'not'],
  [/\bskip\b/g, 'not'],
  [/\bmissed\b/g, 'not'],
  [/\bmiss\b/g, 'not'],
  [/\bno\b/g, 'not'],
  [/\bnever\b/g, 'not'],
  [/\bwithout\b/g, 'not'],
];

const LEMMA_MAP: Readonly<Record<string, string>> = {
  // Sleep
  sleep: 'sleep',
  slept: 'sleep',
  sleeping: 'sleep',
  sleepy: 'sleep',
  insomnia: 'sleep',
  // Stress
  stress: 'stress',
  stressed: 'stress',
  stressing: 'stress',
  stressful: 'stress',
  // Rush
  rush: 'rush',
  rushed: 'rush',
  rushing: 'rush',
  // Scroll
  scroll: 'scroll',
  scrolled: 'scroll',
  scrolling: 'scroll',
  doomscroll: 'scroll',
  doomscrolling: 'scroll',
  // Workout
  workout: 'workout',
  workouts: 'workout',
  lifted: 'workout',
  lifting: 'workout',
  lift: 'workout',
  gym: 'workout',
  trained: 'workout',
  training: 'workout',
  // Outside
  outside: 'outside',
  outdoors: 'outside',
  outdoor: 'outside',
  walked: 'outside',
  walking: 'outside',
  walk: 'outside',
  sunlight: 'outside',
  // Focus
  focus: 'focus',
  focused: 'focus',
  focusing: 'focus',
  concentrated: 'focus',
  // Anxious
  anxious: 'anxious',
  anxiety: 'anxious',
  worried: 'anxious',
  nervous: 'anxious',
  // Tired
  tired: 'tired',
  exhausted: 'tired',
  drained: 'tired',
  fatigued: 'tired',
  // Gratitude
  grateful: 'gratitude',
  gratitude: 'gratitude',
  thankful: 'gratitude',
  // Grounding
  grounding: 'grounding',
  grounded: 'grounding',
  meditated: 'grounding',
  meditating: 'grounding',
  meditation: 'grounding',
  stillness: 'grounding',
  prayer: 'grounding',
  // Late
  late: 'late',
  midnight: 'late',
  // Caffeine
  caffeine: 'caffeine',
  coffee: 'caffeine',
  energy: 'caffeine',
  // Creative play
  guitar: 'creative_play',
  music: 'creative_play',
  writing: 'creative_play',
  coding: 'creative_play',
  skate: 'creative_play',
  skating: 'creative_play',
  // Connection
  wife: 'connection',
  date: 'connection',
  family: 'connection',
  friends: 'connection',
  connected: 'connection',
  // Stuck
  overwhelmed: 'stuck',
  stuck: 'stuck',
  paralyzed: 'stuck',
  procrastinated: 'stuck',
  procrastinating: 'stuck',
};

const STOPWORDS = new Set<string>([
  'the', 'and', 'was', 'were', 'just', 'really', 'very', 'feel', 'felt',
  'today', 'day', 'got', 'had', 'have', 'with', 'that', 'this', 'for',
  'from', 'into', 'about', 'been', 'being', 'much', 'more', 'some',
  'kind', 'like', 'little', 'bit', 'super', 'pretty', 'too', 'still',
  'again', 'back', 'time', 'make', 'made', 'all', 'after', 'before',
  'did', 'do', 'does', 'can', 'could', 'will', 'would', 'has', 'is',
  'are', 'am', 'be', 'to', 'of', 'in', 'on', 'at', 'by', 'as', 'an',
  'a', 'my', 'me', 'i', 'it', 'its', 'so', 'up', 'out', 'off', 'over',
  'well', 'good', 'great', 'nice', 'solid', 'effortless', 'afternoon',
  'evening', 'night', 'morning', 'kept', 'keep', 'fell', 'around',
  'then', 'than', 'when', 'while', 'during', 'through', 'even', 'only',
  'also', 'most', 'way', 'things', 'thing', 'started', 'start', 'went',
  'actually', 'finally', 'almost', 'hours', 'hour', 'minutes', 'mins',
  'need', 'needed', 'tried', 'try', 'took', 'take', 'stay', 'stayed',
  'staying', 'shut', 'down', 'earlier', 'tonight', 'tomorrow', 'protect',
  'clean', 'practice', 'enjoy', 'enjoyed', 'step', 'opening', 'laptop',
  'touching', 'email', 'paid', 'ordinary', 'decent', 'minor', 'recovered',
  'routine', 'checked', 'basics', 'simple', 'swings', 'tasks', 'desk',
  'boundaries', 'away', 'simpler', 'everything', 'mood', 'starting',
  'five', 'minute', 'screens', 'screen', 'caught', 'window', 'reset',
  'block', 'protected', 'steady', 'calm', 'enough', 'quiet',
  'lights', 'lamps', 'overhead', 'noon', 'pace', 'juggling', 'pushed',
  'deadlines', 'pause', 'left', 'heavy', 'mindless', 'balanced', 'unrushed',
]);

interface PhraseDefinition {
  regex: RegExp;
  token: string;
  rawLabel: string;
}

const CURATED_PHRASES: readonly PhraseDefinition[] = [
  { regex: /\bwell[\s-]+rested\b/g, token: 'well_rested', rawLabel: 'well rested' },
  { regex: /\bbad\s+sleep\b|\bpoor\s+sleep\b|\bterrible\s+sleep\b|\brough\s+sleep\b/g, token: 'not_sleep', rawLabel: 'bad sleep' },
  { regex: /\bgood\s+sleep\b|\bsolid\s+sleep\b|\bgreat\s+sleep\b|\bdeep\s+sleep\b/g, token: 'sleep', rawLabel: 'good sleep' },
  { regex: /\bdeep\s+work\b/g, token: 'deep_work', rawLabel: 'deep work' },
  { regex: /\bdate\s+night\b/g, token: 'date_night', rawLabel: 'date night' },
  { regex: /\blate\s+night\b|\bstayed\s+up\s+late\b|\bstaying\s+up\s+late\b|\bup\s+past\s+midnight\b/g, token: 'late_night', rawLabel: 'late night' },
  { regex: /\bmorning\s+walk\b/g, token: 'morning_walk', rawLabel: 'morning walk' },
  { regex: /\bheavy\s+lift\b|\bheavy\s+lifts\b/g, token: 'heavy_lift', rawLabel: 'heavy lift' },
  { regex: /\bbrain\s+fog\b/g, token: 'brain_fog', rawLabel: 'brain fog' },
  { regex: /\bcold\s+shower\b/g, token: 'cold_shower', rawLabel: 'cold shower' },
  { regex: /\bearly\s+wake\b|\bwoke\s+early\b/g, token: 'early_wake', rawLabel: 'early wake' },
  { regex: /\bquiet\s+morning\b/g, token: 'quiet_morning', rawLabel: 'quiet morning' },
  { regex: /\bphone\s+scroll\b|\bphone\s+scrolling\b|\bdoom\s+scroll\b|\bdoom\s+scrolling\b/g, token: 'phone_scroll', rawLabel: 'phone scroll' },
];

const PHRASE_TOKENS = new Set<string>(CURATED_PHRASES.map((p) => p.token));

const DISPLAY_LABELS: Readonly<Record<string, string>> = {
  not_sleep: 'No / Poor Sleep',
  sleep: 'Solid Sleep',
  well_rested: 'Well Rested',
  not_well_rested: 'Not Well Rested',
  not_workout: 'Skipped Workout',
  workout: 'Workout / Lifting',
  not_stress: 'Low Stress',
  stress: 'High Stress',
  not_focus: 'Scattered Focus',
  focus: 'Sharp Focus',
  not_grounding: 'Missed Grounding',
  grounding: 'Grounding / Stillness',
  not_outside: 'Stayed Indoors',
  outside: 'Outside / Walk',
  not_caffeine: 'No Caffeine',
  caffeine: 'Caffeine / Coffee',
  not_rush: 'Unrushed Pace',
  rush: 'Felt Rushed',
  not_scroll: 'Low Scrolling',
  scroll: 'Mindless Scroll',
  not_anxious: 'Calm Mind',
  anxious: 'Anxious / Worried',
  not_tired: 'Not Tired',
  tired: 'Tired / Drained',
  gratitude: 'Gratitude',
  late: 'Late Schedule',
  creative_play: 'Creative Play',
  connection: 'Connection / Time Together',
  stuck: 'Feeling Stuck',
  deep_work: 'Deep Work',
  not_deep_work: 'No Deep Work',
  date_night: 'Date Night',
  late_night: 'Late Night',
  morning_walk: 'Morning Walk',
  not_morning_walk: 'Skipped Morning Walk',
  heavy_lift: 'Heavy Lift',
  brain_fog: 'Brain Fog',
  cold_shower: 'Cold Shower',
  early_wake: 'Early Wake',
  quiet_morning: 'Quiet Morning',
  phone_scroll: 'Phone Scroll',
  // Context tag friendly labels
  'tag:poor_sleep': 'Tag: Poor Sleep',
  'tag:late_night': 'Tag: Late Night',
  'tag:high_stress': 'Tag: High Stress',
  'tag:screen_drift': 'Tag: Screen Drift',
  'tag:travel': 'Tag: Travel',
  'tag:sick': 'Tag: Under the Weather',
  'tag:outdoors': 'Tag: Outdoors',
  'tag:deep_work': 'Tag: Deep Work',
  'tag:social': 'Tag: Social',
  'tag:rested': 'Well Rested',
  'tag:well_rested': 'Well Rested',
  'tag:overloaded': 'Tag: Overloaded',
  'tag:caffeine_late': 'Tag: Late Caffeine',
};

/**
 * Formats any canonical extracted token or context tag into a clean human-readable label.
 */
export function formatSignalLabel(token: string): string {
  if (DISPLAY_LABELS[token]) {
    return DISPLAY_LABELS[token];
  }
  if (token.startsWith('tag:')) {
    const raw = token.slice(4).replace(/[_-]+/g, ' ');
    return `Tag: ${titleCase(raw)}`;
  }
  if (token.startsWith('not_')) {
    const base = token.slice(4).replace(/_/g, ' ');
    return `No ${titleCase(base)}`;
  }
  return titleCase(token.replace(/_/g, ' '));
}

function titleCase(str: string): string {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Step 2: Normalize apostrophes, lowercase, and expand contractions & negation cues
 * BEFORE punctuation stripping.
 */
export function normalizeAndExpandText(raw: string): string {
  let text = raw.toLowerCase().replace(/[\u2018\u2019\u2032]/g, "'");
  for (const [pattern, replacement] of CONTRACTION_RULES) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

/**
 * Normalizes a structured context tag into a clean canonical token.
 */
export function normalizeContextTagToken(tag: string): string {
  const slug = tag
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!slug) return '';

  // Align common context tags cleanly so they don't fragment poorly
  if (slug === 'poor_sleep' || slug === 'bad_sleep') return 'not_sleep';
  if (slug === 'well_rested' || slug === 'rested') return 'well_rested';
  if (slug === 'late_night') return 'late_night';
  if (slug === 'deep_work') return 'deep_work';
  if (slug === 'outdoors' || slug === 'sunlight') return 'outside';
  if (slug === 'high_stress' || slug === 'stressed') return 'stress';
  if (slug === 'screen_drift' || slug === 'doomscroll') return 'phone_scroll';
  return `tag:${slug}`;
}

/**
 * Extracts deduplicated, negation- and phrase-aware canonical tokens from natural journal prose.
 * Also tracks which literal surface words/phrases triggered each canonical token for evidence highlighting.
 */
export function extractTokensFromText(rawText: string): {
  tokens: Set<string>;
  matchedTermsByToken: Map<string, Set<string>>;
} {
  const tokens = new Set<string>();
  const matchedTermsByToken = new Map<string, Set<string>>();

  const recordToken = (token: string, surface: string) => {
    tokens.add(token);
    let set = matchedTermsByToken.get(token);
    if (!set) {
      set = new Set<string>();
      matchedTermsByToken.set(token, set);
    }
    if (surface.trim()) set.add(surface.trim());
  };

  if (!rawText || !rawText.trim()) {
    return { tokens, matchedTermsByToken };
  }

  const expanded = normalizeAndExpandText(rawText);

  // Split into clauses on punctuation AND pivot conjunction boundaries
  const rawClauses = expanded
    .split(/[.,;!?\n]+|\b(?:and\s+then|but|however|though|although|yet)\b/gi)
    .map((c) => c.trim())
    .filter(Boolean);

  const NEGATION_BREAK_WORDS = new Set<string>([
    'and',
    'after',
    'before',
    'then',
    'while',
    'because',
    'so',
    'when',
    'until',
    'since',
    'for',
  ]);

  for (const clause of rawClauses) {
    // Multi-word curated phrase detection BEFORE single-word folding
    let working = clause;
    const sentinelToMeta = new Map<string, { token: string; raw: string }>();
    let sentinelIdx = 0;

    for (const phrase of CURATED_PHRASES) {
      phrase.regex.lastIndex = 0;
      working = working.replace(phrase.regex, (matched) => {
        const sentinel = `__phr_${sentinelIdx}__`;
        sentinelIdx += 1;
        sentinelToMeta.set(sentinel, { token: phrase.token, raw: matched });
        return ` ${sentinel} `;
      });
    }

    // Strip remaining punctuation (preserving our __phr_N__ sentinels)
    const words = working
      .replace(/[^a-z0-9_\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    let negateRemaining = 0;
    let wordsSinceNegation = 0;

    for (const word of words) {
      if (word === 'not') {
        negateRemaining = 2;
        wordsSinceNegation = 0;
        continue;
      }

      if (NEGATION_BREAK_WORDS.has(word)) {
        negateRemaining = 0;
        wordsSinceNegation = 0;
        continue;
      }

      if (negateRemaining > 0) {
        wordsSinceNegation += 1;
        // Strict proximity bound: never let an earlier negation leak across > 3 words
        if (wordsSinceNegation > 3) {
          negateRemaining = 0;
        }
      }

      // Curated multi-word phrase sentinel (preserves negation across bigrams, e.g. "not well rested" -> not_well_rested)
      const phraseMeta = sentinelToMeta.get(word);
      if (phraseMeta) {
        let finalToken = phraseMeta.token;
        if (negateRemaining > 0) {
          if (!finalToken.startsWith('not_')) {
            finalToken = `not_${finalToken}`;
          }
          negateRemaining = 0; // Consuming a full phrase closes this negation span cleanly
        }
        recordToken(
          finalToken,
          finalToken.startsWith('not_') && !phraseMeta.token.startsWith('not_')
            ? `not ${phraseMeta.raw}`
            : phraseMeta.raw
        );
        continue;
      }

      if (STOPWORDS.has(word)) {
        continue;
      }

      if (word.length < 3) {
        continue;
      }

      const stem = LEMMA_MAP[word] ?? word;
      if (STOPWORDS.has(stem)) {
        continue;
      }

      const isKnownStem = Boolean(LEMMA_MAP[word]) || PHRASE_TOKENS.has(stem);
      if (!isKnownStem && stem.length < 4) {
        continue;
      }

      if (negateRemaining > 0) {
        recordToken(`not_${stem}`, `not ${word}`);
        negateRemaining -= 1;
      } else {
        recordToken(stem, word);
      }
    }
  }

  return { tokens, matchedTermsByToken };
}

/**
 * Combines a JournalEntry's structured fields into a single readable string for analysis & evidence display.
 * Avoids double punctuation ("..") when fields already end with terminal punctuation.
 */
export function buildUnifiedJournalText(entry: JournalEntry | undefined): string {
  if (!entry) return '';
  const parts = [entry.win, entry.leak, entry.lever, entry.freeText]
    .map((part) => part.trim())
    .filter(Boolean);
  return parts
    .map((part, idx) => {
      if (idx === parts.length - 1) return part;
      return /[.!?]$/.test(part) ? part : `${part}.`;
    })
    .join(' ');
}

/**
 * Counts words in a JournalEntry for CSV export and coverage stats.
 */
export function countJournalWords(entry: JournalEntry | undefined): number {
  const combined = buildUnifiedJournalText(entry);
  if (!combined) return 0;
  return combined.split(/\s+/).filter(Boolean).length;
}

/**
 * Extracts a concise, readable excerpt from a day's journal text prioritizing the clause
 * that mentions one of the matched terms.
 */
function buildEvidenceSnippet(text: string, matchedTerms: string[]): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= 150) return clean;

  const lower = clean.toLowerCase();
  for (const term of matchedTerms) {
    const idx = lower.indexOf(term.replace(/^not\s+/, '').toLowerCase());
    if (idx >= 0) {
      const start = Math.max(0, idx - 42);
      const end = Math.min(clean.length, idx + 95);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < clean.length ? '…' : '';
      return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
    }
  }
  return `${clean.slice(0, 145).trim()}…`;
}

/**
 * Runs the full local negation- & phrase-aware journal + context tag signal miner.
 * Enforces day-level document deduplication and minimum nPresent >= 3 & nAbsent >= 3 contrast.
 */
export function mineJournalAndContextSignals(
  allLogs: readonly DailyLog[],
  journalsByDate: Map<string, JournalEntry>
): TextMiningResult {
  const sortedLogs = [...allLogs].sort((a, b) => compareDateKeys(a.date, b.date));

  interface DayRecord {
    date: string;
    log: DailyLog;
    overallScore: number;
    journalText: string;
    journalTokens: Set<string>;
    tagTokens: Set<string>;
    allTokens: Set<string>;
    matchedTermsByToken: Map<string, Set<string>>;
  }

  const dayRecords: DayRecord[] = [];
  let daysWithJournalOrTags = 0;

  for (const log of sortedLogs) {
    const overallScore = getLogMetricScore(log, 'overall');
    if (overallScore === null) continue;

    const entry = journalsByDate.get(log.date);
    const journalText = buildUnifiedJournalText(entry);
    const { tokens: journalTokens, matchedTermsByToken } = extractTokensFromText(journalText);

    const tagTokens = new Set<string>();
    for (const rawTag of log.contextTags) {
      const normalized = normalizeContextTagToken(rawTag);
      if (normalized) {
        tagTokens.add(normalized);
        let set = matchedTermsByToken.get(normalized);
        if (!set) {
          set = new Set<string>();
          matchedTermsByToken.set(normalized, set);
        }
        set.add(rawTag);
      }
    }

    const allTokens = new Set<string>([...journalTokens, ...tagTokens]);
    if (allTokens.size > 0) {
      daysWithJournalOrTags += 1;
    }

    dayRecords.push({
      date: log.date,
      log,
      overallScore,
      journalText,
      journalTokens,
      tagTokens,
      allTokens,
      matchedTermsByToken,
    });
  }

  // Gather candidate tokens appearing on >= 3 distinct logged days
  const tokenDays = new Map<string, DayRecord[]>();
  for (const rec of dayRecords) {
    for (const token of rec.allTokens) {
      let arr = tokenDays.get(token);
      if (!arr) {
        arr = [];
        tokenDays.set(token, arr);
      }
      arr.push(rec);
    }
  }

  const energizers: TextSignal[] = [];
  const drainers: TextSignal[] = [];

  for (const [token, presentDays] of tokenDays.entries()) {
    const presentDateSet = new Set(presentDays.map((d) => d.date));
    const absentDays = dayRecords.filter((d) => !presentDateSet.has(d.date));

    if (presentDays.length < 3 || absentDays.length < 3) {
      continue;
    }

    const presentScores = presentDays.map((d) => d.overallScore);
    const absentScores = absentDays.map((d) => d.overallScore);
    const welch = welchTStatAndConfidence(presentScores, absentScores);
    if (welch.status !== 'ok') continue;

    if (Math.abs(welch.delta) < 0.3) continue;

    // Compute per-pillar deltas safely
    const pillarDeltas: Record<Pillar, number | null> = {
      physical: null,
      mental: null,
      spiritual: null,
    };
    for (const p of ['physical', 'mental', 'spiritual'] as const) {
      const pPresent = presentDays
        .map((d) => d.log[p])
        .filter((v): v is number => isValidPillarScore(v));
      const pAbsent = absentDays
        .map((d) => d.log[p])
        .filter((v): v is number => isValidPillarScore(v));
      const pw = welchTStatAndConfidence(pPresent, pAbsent);
      if (pw.status === 'ok') {
        pillarDeltas[p] = pw.delta;
      }
    }

    let hasJournalHit = false;
    let hasTagHit = false;
    const evidence: SignalEvidenceItem[] = [];

    // Newest matching dates first for evidence inspection
    const sortedPresent = [...presentDays].sort((a, b) => compareDateKeys(b.date, a.date));
    for (const d of sortedPresent) {
      const inJ = d.journalTokens.has(token);
      const inT = d.tagTokens.has(token);
      if (inJ) hasJournalHit = true;
      if (inT) hasTagHit = true;

      const matchedTerms = Array.from(d.matchedTermsByToken.get(token) ?? []);
      const source: SignalEvidenceItem['source'] =
        inJ && inT ? 'both' : inJ ? 'journal' : 'context_tag';

      evidence.push({
        date: d.date,
        physical: d.log.physical,
        mental: d.log.mental,
        spiritual: d.log.spiritual,
        snippet:
          d.journalText.length > 0
            ? buildEvidenceSnippet(d.journalText, matchedTerms)
            : `Context tag logged: ${d.log.contextTags.join(', ')}`,
        matchedTerms,
        source,
      });
    }

    const kind: TextSignal['kind'] =
      hasJournalHit && hasTagHit ? 'combined' : hasJournalHit ? 'journal' : 'context_tag';

    const signal: TextSignal = {
      token,
      label: formatSignalLabel(token),
      kind,
      delta: welch.delta,
      pillarDeltas,
      meanPresent: welch.meanA,
      meanAbsent: welch.meanB,
      nPresent: welch.nA,
      nAbsent: welch.nB,
      effectSizeD: welch.cohensD,
      signalTier: welch.signalTier,
      matchingDates: sortedPresent.map((d) => d.date),
      evidence,
    };

    if (welch.delta >= 0.3) {
      energizers.push(signal);
    } else if (welch.delta <= -0.3) {
      drainers.push(signal);
    }
  }

  const tierRank = (t: SignalTier) => (t === 'clear_signal' ? 2 : t === 'early_pattern' ? 1 : 0);

  energizers.sort((a, b) => {
    if (tierRank(b.signalTier) !== tierRank(a.signalTier)) {
      return tierRank(b.signalTier) - tierRank(a.signalTier);
    }
    return b.delta - a.delta;
  });

  drainers.sort((a, b) => {
    if (tierRank(b.signalTier) !== tierRank(a.signalTier)) {
      return tierRank(b.signalTier) - tierRank(a.signalTier);
    }
    return a.delta - b.delta;
  });

  return {
    energizers: energizers.slice(0, 8),
    drainers: drainers.slice(0, 8),
    analyzedDays: dayRecords.length,
    daysWithJournalOrTags,
  };
}
