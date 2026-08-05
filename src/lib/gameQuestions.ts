import { entriesForLang } from "@/data/vocab";
import { DEFAULT_SCRIPT, displayUsesCjk, displayWord, Language, ScriptPref, VocabEntry, WordProgress } from "./types";
import { shuffled } from "./random";
import { isActiveLearningWord } from "./store";

export interface GameOption {
  label: string;
  correct: boolean;
  /** rendered in target script (needs CJK font class) */
  targetScript: boolean;
}

export interface GameQuestion {
  entry: VocabEntry;
  /** what the player sees */
  prompt: string;
  /** prompt is in the target language script */
  promptTarget: boolean;
  options: GameOption[];
}

/** target-side label under the current script preference */
function targetLabel(e: VocabEntry, pref: ScriptPref): string {
  return displayWord(e, pref);
}

/**
 * Build quiz questions for mini-games strictly from the learner's own
 * collected words — no strangers on the board. With a tiny collection
 * (2–3 words) the answer grid shrinks to match, so games are playable
 * from the very first session.
 */
export function makeQuestions(
  lang: Language,
  count: number,
  progress: Record<string, WordProgress>,
  rand: () => number = Math.random,
  pref: ScriptPref = DEFAULT_SCRIPT
): GameQuestion[] {
  // only collected words still in the active learning rotation
  const pool = entriesForLang(lang).filter((e) => progress[e.id] && isActiveLearningWord(progress[e.id]));
  if (pool.length < 2) return [];

  const cjk = pool.length > 0 && displayUsesCjk(pool[0], pref);
  const optionCount = Math.min(3, pool.length);
  const picks: VocabEntry[] = [];
  // sample with reshuffle-on-exhaust so long runs don't repeat back-to-back
  let bag = shuffled(pool, rand);
  for (let i = 0; i < count; i++) {
    if (bag.length === 0) bag = shuffled(pool, rand);
    picks.push(bag.pop()!);
  }

  return picks.map((entry) => {
    const toEnglish = rand() < 0.5;
    const ds = distractorsFromPool(entry, pool, optionCount - 1, rand);
    const options = shuffled(
      [entry, ...ds].map((e) => ({
        label: toEnglish ? e.meaning : targetLabel(e, pref),
        correct: e.id === entry.id,
        targetScript: !toEnglish && cjk,
      })),
      rand
    );
    return {
      entry,
      prompt: toEnglish ? targetLabel(entry, pref) : entry.meaning,
      promptTarget: toEnglish,
      options,
    };
  });
}

/** distractors drawn only from the learner's own words, deduped by meaning */
function distractorsFromPool(
  entry: VocabEntry,
  pool: VocabEntry[],
  n: number,
  rand: () => number
): VocabEntry[] {
  const others = pool.filter((e) => e.id !== entry.id);
  const picked: VocabEntry[] = [];
  const used = new Set<string>([entry.meaning]);
  for (const e of shuffled(others, rand)) {
    if (picked.length >= n) break;
    if (used.has(e.meaning)) continue;
    used.add(e.meaning);
    picked.push(e);
  }
  // meaning collisions exhausted the pool — allow duplicates rather than
  // shrinking below two options
  if (picked.length < n) {
    for (const e of shuffled(others, rand)) {
      if (picked.length >= n) break;
      if (picked.includes(e)) continue;
      picked.push(e);
    }
  }
  return picked;
}
