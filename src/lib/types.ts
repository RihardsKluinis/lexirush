/** Core domain types shared across the app. */

export type Language = "fr" | "ja" | "zh";

export const LANGUAGES: Language[] = ["fr", "ja", "zh"];

export interface LanguageMeta {
  code: Language;
  name: string;
  nativeName: string;
  flag: string;
  /** BCP-47 locale used for speech synthesis */
  speechLocale: string;
  /** css class that remaps --acc-a/--acc-b */
  accentClass: string;
  /** css class providing the right CJK font stack */
  fontClass: string;
  tagline: string;
}

export const LANGUAGE_META: Record<Language, LanguageMeta> = {
  fr: {
    code: "fr",
    name: "French",
    nativeName: "Français",
    flag: "🇫🇷",
    speechLocale: "fr-FR",
    accentClass: "lang-fr",
    fontClass: "",
    tagline: "Cafés, cinema and cobalt-blue evenings",
  },
  ja: {
    code: "ja",
    name: "Japanese",
    nativeName: "日本語",
    flag: "🇯🇵",
    speechLocale: "ja-JP",
    accentClass: "lang-ja",
    fontClass: "font-ja",
    tagline: "Neon nights, quiet mornings, precise beauty",
  },
  zh: {
    code: "zh",
    name: "Mandarin",
    nativeName: "中文",
    flag: "🇨🇳",
    speechLocale: "zh-CN",
    accentClass: "lang-zh",
    fontClass: "font-zh",
    tagline: "A billion conversations, four tones, gold light",
  },
};

export type TopicId =
  | "greetings"
  | "introductions"
  | "numbers"
  | "time"
  | "family"
  | "food"
  | "travel"
  | "shopping"
  | "work"
  | "school"
  | "home"
  | "emotions"
  | "health"
  | "daily-actions"
  | "conversation";

export interface TopicMeta {
  id: TopicId;
  name: string;
  icon: string;
  blurb: string;
}

export const TOPICS: TopicMeta[] = [
  { id: "greetings", name: "Greetings", icon: "👋", blurb: "First words, warm openings" },
  { id: "introductions", name: "Introductions", icon: "🤝", blurb: "Who you are, who they are" },
  { id: "numbers", name: "Numbers", icon: "🔢", blurb: "Counting, prices, quantities" },
  { id: "time", name: "Time", icon: "⏰", blurb: "Days, hours, now and later" },
  { id: "family", name: "Family", icon: "👪", blurb: "The people closest to you" },
  { id: "food", name: "Food & Drink", icon: "🍜", blurb: "Ordering, eating, enjoying" },
  { id: "travel", name: "Travel", icon: "✈️", blurb: "Getting there and around" },
  { id: "shopping", name: "Shopping", icon: "🛍️", blurb: "Buying, prices, wanting" },
  { id: "work", name: "Work", icon: "💼", blurb: "Jobs, offices, doing" },
  { id: "school", name: "School", icon: "🎓", blurb: "Learning and studying" },
  { id: "home", name: "Home", icon: "🏠", blurb: "Rooms, things, living" },
  { id: "emotions", name: "Emotions", icon: "💫", blurb: "Feeling and expressing" },
  { id: "health", name: "Health", icon: "🩺", blurb: "Body, wellbeing, help" },
  { id: "daily-actions", name: "Daily Actions", icon: "🔁", blurb: "Verbs you use every day" },
  { id: "conversation", name: "Conversation", icon: "💬", blurb: "Glue words that keep talk flowing" },
];

export type Difficulty = 1 | 2 | 3;

export interface SentenceToken {
  /** the token as it appears in the sentence */
  surface: string;
  /** short English gloss; empty string for pure punctuation */
  gloss: string;
  /** reading: kana for ja, pinyin for zh, omitted for fr */
  reading?: string;
}

export interface ExampleSentence {
  text: string;
  translation: string;
  /** word-by-word breakdown (tap-to-inspect in the UI) */
  tokens: SentenceToken[];
}

export interface VocabEntry {
  /** stable id: `${lang}-${freqRank}` */
  id: string;
  lang: Language;
  /** target word or phrase in native script */
  headword: string;
  meaning: string;
  pos:
    | "noun"
    | "verb"
    | "adjective"
    | "adverb"
    | "pronoun"
    | "phrase"
    | "particle"
    | "number"
    | "interjection"
    | "conjunction"
    | "preposition"
    | "determiner";
  /** 1-based curated frequency/usefulness rank; pack N covers (N-1)*100+1 … N*100 */
  freqRank: number;
  topics: TopicId[];
  difficulty: Difficulty;
  /** French: IPA where useful */
  ipa?: string;
  /** Japanese: kana reading */
  kana?: string;
  /** Japanese: Hepburn romaji */
  romaji?: string;
  /** Chinese: pinyin with tone marks */
  pinyin?: string;
  example: ExampleSentence;
  /** provenance for the attribution page */
  source: string;
  license: string;
}

export const PACK_SIZE = 100;

export function packOf(entry: VocabEntry): number {
  return Math.ceil(entry.freqRank / PACK_SIZE);
}

export interface PackMeta {
  number: number;
  from: number;
  to: number;
  title: string;
}

export function packMeta(n: number): PackMeta {
  return {
    number: n,
    from: (n - 1) * PACK_SIZE + 1,
    to: n * PACK_SIZE,
    title: `Words ${(n - 1) * PACK_SIZE + 1}–${n * PACK_SIZE}`,
  };
}

/* ── learner progress ───────────────────────────────────────── */

export type WordStage =
  | "new" // never introduced
  | "learning" // introduced, in short-interval steps
  | "reviewing" // graduated to day-scale intervals
  | "mastered"; // long, stable intervals

export interface WordProgress {
  wordId: string;
  lang: Language;
  stage: WordStage;
  /** SM-2-style ease factor, adapted by accuracy/speed/confidence */
  ease: number;
  /** current interval in minutes */
  intervalMin: number;
  /** epoch ms when next due */
  dueAt: number;
  reps: number;
  lapses: number;
  /** consecutive correct answers */
  streak: number;
  /** learner flagged as difficult */
  difficult: boolean;
  /** learner parked this word: kept in the collection but excluded from
      mini-games (and de-prioritised in review) until un-shelved */
  shelved?: boolean;
  /** epoch ms of first learn */
  learnedAt: number;
  lastReviewedAt: number;
  /** rolling average response time, ms */
  avgResponseMs: number;
}

/* ── script display preference ──────────────────────────────── */

export interface ScriptPref {
  /** Japanese words shown as kanji (written form), kana reading, or romaji */
  ja: "kanji" | "kana" | "romaji";
  /** Chinese words shown as hanzi or pinyin */
  zh: "hanzi" | "pinyin";
}

export const DEFAULT_SCRIPT: ScriptPref = { ja: "kanji", zh: "hanzi" };

/** the string to render for a word under the current script preference */
export function displayWord(entry: VocabEntry, pref: ScriptPref): string {
  if (entry.lang === "ja") {
    if (pref.ja === "kana") return entry.kana ?? entry.headword;
    if (pref.ja === "romaji") return entry.romaji ?? entry.kana ?? entry.headword;
    return entry.headword;
  }
  if (entry.lang === "zh") {
    if (pref.zh === "pinyin") return entry.pinyin ?? entry.headword;
    return entry.headword;
  }
  return entry.headword;
}

/** whether the displayed form still needs the CJK pixel font (romaji/pinyin don't) */
export function displayUsesCjk(entry: VocabEntry, pref: ScriptPref): boolean {
  if (entry.lang === "ja") return pref.ja !== "romaji";
  if (entry.lang === "zh") return pref.zh !== "pinyin";
  return false;
}

/** secondary reading line to show under the main form (null if redundant) */
export function displayReading(entry: VocabEntry, pref: ScriptPref): string | null {
  if (entry.lang === "ja") {
    if (pref.ja === "kanji") {
      const parts = [entry.kana !== entry.headword ? entry.kana : null, entry.romaji].filter(Boolean);
      return parts.join(" · ") || null;
    }
    if (pref.ja === "kana") return entry.romaji ?? null;
    return null; // romaji shown as main form
  }
  if (entry.lang === "zh") {
    return pref.zh === "hanzi" ? entry.pinyin ?? null : null;
  }
  return entry.ipa ?? null;
}

export type ReviewMode =
  | "flashcard" // memory card: see the word, flip to reveal, self-rate
  | "sketch-to-english" // target word + sketch → type English
  | "sketch-to-target" // English + sketch → type target
  | "type-target-to-english" // target word → type English
  | "type-english-to-target" // English → type target word
  | "mc-target-to-english" // target → choose English
  | "mc-english-to-target" // English → choose target
  | "audio-identify" // hear it → pick the word
  | "cloze" // sentence blank → pick/type the word
  | "pronunciation-match"; // reading/romaji/pinyin → pick spelling

export interface ReviewResult {
  wordId: string;
  mode: ReviewMode;
  correct: boolean;
  responseMs: number;
  /** learner self-rating after reveal: 0 hard · 1 good · 2 easy */
  confidence: 0 | 1 | 2;
  at: number;
}

export interface GameScore {
  game: "tower" | "army" | "blitz" | "whack" | "meteor" | "pairs" | "spell" | "ninja" | "drop" | "cannon" | "horde";
  lang: Language;
  score: number;
  detail: string;
  at: number;
}

export interface UserProfile {
  name: string;
  createdAt: number;
  dailyGoal: number; // new words per day
  lastActiveLang: Language;
  xp: number;
  /** consecutive days with activity */
  streakDays: number;
  lastActiveDay: string; // YYYY-MM-DD
  soundEnabled: boolean;
  effectsVolume: number; // 0..1
  onboarded: boolean;
  /** how target words are displayed per language */
  scriptPref?: ScriptPref;
  /** the ~30s intro cinematic has been watched (or skipped) */
  introSeen?: boolean;
  /** missed days quietly forgiven by streak grace (YYYY-MM-DD, most recent last) */
  streakGraceDays?: string[];
  /** streak milestone chests already opened (their day thresholds) */
  streakMilestonesClaimed?: number[];
}

export const DEFAULT_PROFILE: UserProfile = {
  name: "",
  createdAt: 0,
  dailyGoal: 5,
  lastActiveLang: "fr",
  xp: 0,
  streakDays: 0,
  lastActiveDay: "",
  soundEnabled: true,
  effectsVolume: 0.8,
  onboarded: false,
  scriptPref: DEFAULT_SCRIPT,
  introSeen: false,
  streakGraceDays: [],
  streakMilestonesClaimed: [],
};

/** XP → level: level n needs n*100 XP beyond the previous */
export function levelFromXp(xp: number): { level: number; into: number; needed: number } {
  let level = 1;
  let remaining = xp;
  while (remaining >= level * 100) {
    remaining -= level * 100;
    level += 1;
  }
  return { level, into: remaining, needed: level * 100 };
}

/** games open as soon as there's anything to play with — 2 collected words
    in the active language; no review requirement */
export const GAME_UNLOCK = { wordsLearned: 2 };

/* ── level map progress ─────────────────────────────────────── */

export interface LevelProgress {
  /** best star result (0 = attempted, never cleared) */
  stars: 0 | 1 | 2 | 3;
  bestScore: number;
  /** total runs on this node, wins and losses */
  attempts: number;
  /** epoch ms of first clear (0 while uncleared) */
  completedAt: number;
}

/** per-language map progress, keyed by node index */
export type LevelsState = Partial<Record<Language, Record<number, LevelProgress>>>;
