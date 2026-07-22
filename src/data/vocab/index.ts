import { Language, TopicId, VocabEntry, packOf } from "@/lib/types";
import frRaw from "./generated/fr.json";
import jaRaw from "./generated/ja.json";
import zhRaw from "./generated/zh.json";

/**
 * Curated vocabulary packs.
 *
 * The JSON files are produced by the content pipeline (see scripts/) and
 * hand-reviewed. This module normalizes them into typed VocabEntry records
 * with stable ids of the form `${lang}-${freqRank}`.
 */

type RawEntry = Omit<VocabEntry, "id" | "lang">;

function hydrate(raw: unknown, lang: Language): VocabEntry[] {
  const list = raw as RawEntry[];
  return list
    .map((e) => ({ ...e, id: `${lang}-${e.freqRank}`, lang }))
    .sort((a, b) => a.freqRank - b.freqRank);
}

export const VOCAB: Record<Language, VocabEntry[]> = {
  fr: hydrate(frRaw, "fr"),
  ja: hydrate(jaRaw, "ja"),
  zh: hydrate(zhRaw, "zh"),
};

const byId = new Map<string, VocabEntry>();
for (const lang of Object.keys(VOCAB) as Language[]) {
  for (const e of VOCAB[lang]) byId.set(e.id, e);
}

export function getEntry(id: string): VocabEntry | undefined {
  return byId.get(id);
}

export function entriesForLang(lang: Language): VocabEntry[] {
  return VOCAB[lang];
}

export function entriesForTopic(lang: Language, topic: TopicId): VocabEntry[] {
  return VOCAB[lang].filter((e) => e.topics.includes(topic));
}

export function entriesForPack(lang: Language, pack: number): VocabEntry[] {
  return VOCAB[lang].filter((e) => packOf(e) === pack);
}

export function packCount(lang: Language): number {
  return Math.max(1, Math.ceil(VOCAB[lang].length / 100));
}

/** distractor pool for quizzes: same language, prefer same part of speech */
export function distractors(entry: VocabEntry, n: number, rand: () => number = Math.random): VocabEntry[] {
  const pool = VOCAB[entry.lang].filter((e) => e.id !== entry.id);
  const samePos = pool.filter((e) => e.pos === entry.pos && e.meaning !== entry.meaning);
  const source = samePos.length >= n ? samePos : pool;
  const picked: VocabEntry[] = [];
  const used = new Set<string>([entry.meaning]);
  const shuffledPool = [...source].sort(() => rand() - 0.5);
  for (const e of shuffledPool) {
    if (picked.length >= n) break;
    if (used.has(e.meaning)) continue;
    used.add(e.meaning);
    picked.push(e);
  }
  // top up from anywhere if same-pos pool was too small after dedupe
  if (picked.length < n) {
    for (const e of [...pool].sort(() => rand() - 0.5)) {
      if (picked.length >= n) break;
      if (used.has(e.meaning) || picked.includes(e)) continue;
      used.add(e.meaning);
      picked.push(e);
    }
  }
  return picked;
}
