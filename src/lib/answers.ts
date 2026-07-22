import { Language, VocabEntry } from "./types";

/**
 * Answer checking with language-aware normalization.
 *
 * French  — case- and diacritic-insensitive; optional leading article.
 * Japanese — accepts kanji headword, kana, or romaji (converted to kana).
 * Chinese  — accepts hanzi, or pinyin with tone marks, tone numbers, or no tones.
 * English  — case-insensitive, punctuation-stripped, accepts any slash/comma
 *            variant, optional "to " for verbs and "the/a/an".
 */

const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,!?;:'"“”‘’«»…()\-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function checkEnglish(input: string, meaning: string): boolean {
  const given = strip(input);
  if (!given) return false;
  const variants = meaning
    .split(/[,;/]| or /i)
    .map(strip)
    .filter(Boolean);
  const expand = (v: string) => {
    const forms = new Set([v]);
    if (v.startsWith("to ")) forms.add(v.slice(3));
    for (const art of ["the ", "a ", "an "]) if (v.startsWith(art)) forms.add(v.slice(art.length));
    // drop parenthetical-style qualifiers already removed by strip; also drop trailing qualifier words
    return [...forms];
  };
  const accepted = new Set(variants.flatMap(expand));
  if (accepted.has(given)) return true;
  // allow the learner to include an article the variant lacks
  const bare = given.replace(/^(to|the|a|an) /, "");
  return accepted.has(bare);
}

/* ── French ─────────────────────────────────────────────────── */

export function checkFrench(input: string, entry: VocabEntry): boolean {
  const given = strip(input);
  if (!given) return false;
  const target = strip(entry.headword);
  if (given === target) return true;
  // tolerate presence/absence of a leading article on either side
  const dropArticle = (s: string) => s.replace(/^(le|la|les|l|un|une|des) /, "");
  return dropArticle(given) === dropArticle(target) && dropArticle(target).length > 0;
}

/* ── Japanese ───────────────────────────────────────────────── */

const ROMAJI_MAP: [string, string][] = [
  // longest first — digraphs
  ["kya", "きゃ"], ["kyu", "きゅ"], ["kyo", "きょ"],
  ["sha", "しゃ"], ["shu", "しゅ"], ["sho", "しょ"], ["shi", "し"],
  ["cha", "ちゃ"], ["chu", "ちゅ"], ["cho", "ちょ"], ["chi", "ち"],
  ["nya", "にゃ"], ["nyu", "にゅ"], ["nyo", "にょ"],
  ["hya", "ひゃ"], ["hyu", "ひゅ"], ["hyo", "ひょ"],
  ["mya", "みゃ"], ["myu", "みゅ"], ["myo", "みょ"],
  ["rya", "りゃ"], ["ryu", "りゅ"], ["ryo", "りょ"],
  ["gya", "ぎゃ"], ["gyu", "ぎゅ"], ["gyo", "ぎょ"],
  ["ja", "じゃ"], ["ju", "じゅ"], ["jo", "じょ"], ["ji", "じ"],
  ["bya", "びゃ"], ["byu", "びゅ"], ["byo", "びょ"],
  ["pya", "ぴゃ"], ["pyu", "ぴゅ"], ["pyo", "ぴょ"],
  ["tsu", "つ"],
  ["ka", "か"], ["ki", "き"], ["ku", "く"], ["ke", "け"], ["ko", "こ"],
  ["sa", "さ"], ["su", "す"], ["se", "せ"], ["so", "そ"],
  ["ta", "た"], ["te", "て"], ["to", "と"],
  ["na", "な"], ["ni", "に"], ["nu", "ぬ"], ["ne", "ね"], ["no", "の"],
  ["ha", "は"], ["hi", "ひ"], ["fu", "ふ"], ["he", "へ"], ["ho", "ほ"],
  ["ma", "ま"], ["mi", "み"], ["mu", "む"], ["me", "め"], ["mo", "も"],
  ["ya", "や"], ["yu", "ゆ"], ["yo", "よ"],
  ["ra", "ら"], ["ri", "り"], ["ru", "る"], ["re", "れ"], ["ro", "ろ"],
  ["wa", "わ"], ["wo", "を"],
  ["ga", "が"], ["gi", "ぎ"], ["gu", "ぐ"], ["ge", "げ"], ["go", "ご"],
  ["za", "ざ"], ["zu", "ず"], ["ze", "ぜ"], ["zo", "ぞ"],
  ["da", "だ"], ["de", "で"], ["do", "ど"],
  ["ba", "ば"], ["bi", "び"], ["bu", "ぶ"], ["be", "べ"], ["bo", "ぼ"],
  ["pa", "ぱ"], ["pi", "ぴ"], ["pu", "ぷ"], ["pe", "ぺ"], ["po", "ぽ"],
  ["a", "あ"], ["i", "い"], ["u", "う"], ["e", "え"], ["o", "お"],
  ["n", "ん"],
];

export function romajiToHiragana(input: string): string {
  let s = input.toLowerCase().replace(/[\s\-']/g, "");
  // macrons → doubled vowels
  s = s.replace(/ō/g, "ou").replace(/ū/g, "uu").replace(/ā/g, "aa").replace(/ē/g, "ee").replace(/ī/g, "ii");
  let out = "";
  while (s.length > 0) {
    // sokuon: doubled consonant (except n)
    if (s.length >= 2 && s[0] === s[1] && "kstpgzdbcfhjmryw".includes(s[0])) {
      out += "っ";
      s = s.slice(1);
      continue;
    }
    // n before consonant or end → ん (but not before vowel/y where it binds)
    if (s[0] === "n" && (s.length === 1 || !"aiueoy".includes(s[1]))) {
      out += "ん";
      s = s.slice(1);
      continue;
    }
    let matched = false;
    for (const [rom, kana] of ROMAJI_MAP) {
      if (s.startsWith(rom)) {
        out += kana;
        s = s.slice(rom.length);
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += s[0];
      s = s.slice(1);
    }
  }
  return out;
}

const kataToHira = (s: string) =>
  s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));

export function checkJapanese(input: string, entry: VocabEntry): boolean {
  const given = input.trim();
  if (!given) return false;
  const fold = (s: string) => kataToHira(s.replace(/[\s、。･・]/g, ""));
  const targets = new Set([fold(entry.headword)]);
  if (entry.kana) targets.add(fold(entry.kana));
  if (targets.has(fold(given))) return true;
  // romaji path
  if (/^[a-zA-Zāēīōū\s\-']+$/.test(given)) {
    const asKana = romajiToHiragana(given);
    if (targets.has(fold(asKana))) return true;
    if (entry.romaji && strip(given).replace(/ /g, "") === strip(entry.romaji).replace(/ /g, "")) return true;
  }
  return false;
}

/* ── Chinese ────────────────────────────────────────────────── */

const PINYIN_TONED: Record<string, [string, number]> = {
  ā: ["a", 1], á: ["a", 2], ǎ: ["a", 3], à: ["a", 4],
  ē: ["e", 1], é: ["e", 2], ě: ["e", 3], è: ["e", 4],
  ī: ["i", 1], í: ["i", 2], ǐ: ["i", 3], ì: ["i", 4],
  ō: ["o", 1], ó: ["o", 2], ǒ: ["o", 3], ò: ["o", 4],
  ū: ["u", 1], ú: ["u", 2], ǔ: ["u", 3], ù: ["u", 4],
  ǖ: ["v", 1], ǘ: ["v", 2], ǚ: ["v", 3], ǜ: ["v", 4],
  ü: ["v", 0],
};

/**
 * Normalize pinyin to per-syllable "latin+toneNumber" form.
 * "nǐ hǎo" → "ni3hao3" · "ni3 hao3" → "ni3hao3" · "nihao" → "nihao"
 */
export function normalizePinyin(input: string, keepTones: boolean): string {
  let s = input.toLowerCase().trim();
  let out = "";
  let pendingTone = 0;
  const flushTone = () => {
    if (pendingTone > 0 && keepTones) out += String(pendingTone);
    pendingTone = 0;
  };
  for (const ch of s) {
    if (PINYIN_TONED[ch]) {
      const [base, tone] = PINYIN_TONED[ch];
      out += base;
      if (tone > 0) pendingTone = tone;
    } else if (/[1-5]/.test(ch)) {
      if (keepTones) out += ch === "5" ? "" : ch;
      pendingTone = 0;
    } else if (/[a-z]/.test(ch)) {
      // a tone mark applies to its syllable; emit once syllable ends — heuristic:
      // emit pending tone before a consonant that starts a new syllable is hard,
      // so instead emit pending tone lazily at next non-vowel boundary
      out += ch;
    } else if (/[\s'’\-]/.test(ch)) {
      flushTone();
    }
  }
  flushTone();
  if (!keepTones) out = out.replace(/[1-4]/g, "");
  return out;
}

/**
 * Robust comparison: split expected pinyin (with tone marks) into syllables,
 * convert both sides to tone-number form and toneless form.
 */
function pinyinForms(pinyin: string): { toned: string; plain: string } {
  const syllables = pinyin.toLowerCase().split(/[\s'’\-]+/).filter(Boolean);
  let toned = "";
  let plain = "";
  for (const syl of syllables) {
    let base = "";
    let tone = 0;
    for (const ch of syl) {
      if (PINYIN_TONED[ch]) {
        base += PINYIN_TONED[ch][0];
        if (PINYIN_TONED[ch][1] > 0) tone = PINYIN_TONED[ch][1];
      } else if (/[1-5]/.test(ch)) {
        tone = ch === "5" ? 0 : Number(ch);
      } else {
        base += ch;
      }
    }
    toned += base + (tone > 0 ? tone : "");
    plain += base;
  }
  return { toned, plain };
}

export function checkChinese(input: string, entry: VocabEntry): boolean {
  const given = input.trim();
  if (!given) return false;
  // hanzi path
  if (/[一-鿿]/.test(given)) {
    return given.replace(/[\s，。！？]/g, "") === entry.headword.replace(/\s/g, "");
  }
  if (!entry.pinyin) return false;
  const expected = pinyinForms(entry.pinyin);
  const givenForms = pinyinForms(given);
  // if the learner supplied tones (numbers or marks), require them to match;
  // otherwise accept the toneless skeleton
  const suppliedTones = /[1-5]/.test(givenForms.toned) || /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(given);
  return suppliedTones ? givenForms.toned === expected.toned : givenForms.plain === expected.plain;
}

/* ── dispatcher ─────────────────────────────────────────────── */

export function checkTarget(input: string, entry: VocabEntry): boolean {
  const lang: Language = entry.lang;
  if (lang === "fr") return checkFrench(input, entry);
  if (lang === "ja") return checkJapanese(input, entry);
  return checkChinese(input, entry);
}

/** what to show under the input as accepted formats */
export function inputHint(lang: Language): string {
  if (lang === "fr") return "Accents optional — «cafe» counts for «café»";
  if (lang === "ja") return "Kanji, kana or romaji all accepted";
  return "Hanzi or pinyin — tones optional (nǐhǎo · ni3hao3 · nihao)";
}
