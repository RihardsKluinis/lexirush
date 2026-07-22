#!/usr/bin/env node
/**
 * LexiRush vocabulary builder.
 *
 * Reads the curated word lists (words-{fr,ja,zh}.mjs — 600 rows each) and
 * emits src/data/vocab/generated/{fr,ja,zh}.json in the app's VocabEntry
 * shape (minus id/lang, added at load time).
 *
 * Example sentences: entries whose headword already exists in the current
 * generated JSON keep their hand-written example (and ipa/kana/romaji/
 * pinyin); new entries get a template sentence chosen by part of speech —
 * every template is grammatical for the words assigned to it, and rows can
 * pin a specific frame via their optional last element.
 *
 * Run: node scripts/curate/build.mjs
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import fr from "./words-fr.mjs";
import ja from "./words-ja.mjs";
import zh from "./words-zh.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "src", "data", "vocab", "generated");

/* ── code maps ──────────────────────────────────────────────── */

const TOPICS = {
  g: "greetings",
  i: "introductions",
  N: "numbers",
  t: "time",
  F: "family",
  o: "food",
  T: "travel",
  s: "shopping",
  w: "work",
  S: "school",
  h: "home",
  e: "emotions",
  H: "health",
  d: "daily-actions",
  x: "conversation",
};

const POS = {
  n: "noun",
  v: "verb",
  a: "adjective", // fr/zh adjective · ja i-adjective
  A: "adjective", // ja na-adjective (same output pos, frames identical)
  b: "adverb",
  p: "pronoun",
  f: "phrase",
  j: "interjection",
  c: "conjunction",
  r: "preposition",
  d: "determiner",
  m: "number",
};

/* ── helpers ────────────────────────────────────────────────── */

/** first meaning alternative, parentheticals stripped: "to eat / to have" → "to eat" */
function short(meaning) {
  return meaning.split("/")[0].replace(/\([^)]*\)/g, "").trim();
}

/** "to eat" → "eat" */
function base(meaning) {
  return short(meaning).replace(/^to /, "");
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** true when the gloss already carries its own article/determiner */
function hasArticle(m) {
  return /^(a |an |the |my |your |some )/i.test(m);
}

/** "water" → "the water"; "Monday"/"a cold" stay as-is (proper noun / already articled) */
function theArt(m) {
  return /^[A-Z]/.test(m) || hasArticle(m) ? m : `the ${m}`;
}

/** "girl" → "a girl", "egg" → "an egg"; "France"/"a cold" stay as-is */
function anArt(m) {
  return /^[A-Z]/.test(m) || hasArticle(m) ? m : `${/^[aeiou]/i.test(m) ? "an" : "a"} ${m}`;
}

/** "dance" → "dancing", "swim" → "swimming", "play" → "playing" */
function gerund(b) {
  if (/e$/.test(b) && !/ee$/.test(b)) return b.slice(0, -1) + "ing";
  if (/[^aeiou][aeiou][bdgmnprt]$/.test(b)) return b + b.slice(-1) + "ing";
  return b + "ing";
}

const t = (surface, gloss = "", reading) => (reading ? { surface, gloss, reading } : { surface, gloss });

/* ── kana → Hepburn-ish romaji (wapuro long vowels) ─────────── */

const KANA = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "o", ん: "n",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", っ: "*", ゃ: "!ya", ゅ: "!yu", ょ: "!yo",
};
// katakana share the mapping via codepoint shift
for (const [k, v] of Object.entries({ ...KANA })) {
  const code = k.codePointAt(0);
  if (code >= 0x3041 && code <= 0x3096) KANA[String.fromCodePoint(code + 0x60)] = v;
}
KANA["ー"] = "-";

const ROMAJI_EXCEPTIONS = { こんにちは: "konnichiwa", こんばんは: "konbanwa" };

function kanaToRomaji(kana) {
  if (ROMAJI_EXCEPTIONS[kana]) return ROMAJI_EXCEPTIONS[kana];
  let out = "";
  let smallTsu = false;
  for (const ch of kana) {
    let r = KANA[ch];
    if (r === undefined) return null; // contains kanji or unknown — caller decides
    if (r === "*") {
      smallTsu = true;
      continue;
    }
    if (r === "-") {
      const last = out.match(/[aiueo]$/);
      if (last) out += last[0];
      continue;
    }
    if (r.startsWith("!")) {
      // digraph: きゃ → ki + !ya → kya
      out = out.replace(/(sh|ch|j|[kgsztdnhbpmr])i$/, "$1");
      r = r.slice(1).replace(/^y/, (m) => (/(sh|ch|j)$/.test(out) ? "" : m));
    }
    if (smallTsu) {
      out += r.charAt(0) === "c" ? "t" : r.charAt(0);
      smallTsu = false;
    }
    out += r;
  }
  return out;
}

/* ── sentence frames ────────────────────────────────────────── */
/* Each frame: (w) => { text, translation, tokens }
   w = { head, reading (kana|pinyin|null), meaning }                */

export const FRAMES_BY_LANG = {};

/** stable FNV-1a hash → de-clusters frame choice so neighbouring words of
    the same part of speech don't land on the same template */
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** French plural nouns carry a "les "/"des " article and need verb/agreement
    swaps ("où sont", "ce sont") to stay grammatical */
const frPl = (h) => /^(les |des )/i.test(h);

/* Every frame below is grammatical for ANY word of its part of speech — no
   topic assumptions — so a hash can shuffle them freely. Readings on the
   fixed helper tokens are hand-checked; the headword brings its own. */

const FR_FRAMES = {
  noun: [
    (w) => ({ text: `Voici ${w.head}.`, translation: `${frPl(w.head) ? "Here are" : "Here is"} ${theArt(base(w.meaning))}.`, tokens: [t("Voici", "here is"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Je cherche ${w.head}.`, translation: `I'm looking for ${theArt(base(w.meaning))}.`, tokens: [t("Je", "I"), t("cherche", "am looking for"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Où ${frPl(w.head) ? "sont" : "est"} ${w.head} ?`, translation: `Where ${frPl(w.head) ? "are" : "is"} ${theArt(base(w.meaning))}?`, tokens: [t("Où", "where"), t(frPl(w.head) ? "sont" : "est", frPl(w.head) ? "are" : "is"), t(w.head, short(w.meaning)), t("?")] }),
    (w) => ({ text: `${frPl(w.head) ? "Ce sont" : "C'est"} ${w.head}.`, translation: `${frPl(w.head) ? "These are" : "It's"} ${theArt(base(w.meaning))}.`, tokens: [t(frPl(w.head) ? "Ce sont" : "C'est", frPl(w.head) ? "these are" : "it is"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `J'aime ${w.head}.`, translation: `I like ${base(w.meaning)}.`, tokens: [t("J'aime", "I like"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Je voudrais ${w.head}.`, translation: `I would like ${theArt(base(w.meaning))}.`, tokens: [t("Je", "I"), t("voudrais", "would like"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Il me faut ${w.head}.`, translation: `I need ${theArt(base(w.meaning))}.`, tokens: [t("Il me faut", "I need"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `${cap(w.head)}, c'est important.`, translation: `${cap(base(w.meaning))} ${frPl(w.head) ? "are" : "is"} important.`, tokens: [t(cap(w.head), short(w.meaning)), t(","), t("c'est", "is"), t("important", "important"), t(".")] }),
  ],
  verb: [
    (w) => ({ text: `Je vais ${w.head}.`, translation: `I'm going to ${base(w.meaning)}.`, tokens: [t("Je", "I"), t("vais", "am going to"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `J'aime ${w.head}.`, translation: `I like to ${base(w.meaning)}.`, tokens: [t("J'aime", "I like to"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Je veux ${w.head}.`, translation: `I want to ${base(w.meaning)}.`, tokens: [t("Je", "I"), t("veux", "want to"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Je peux ${w.head}.`, translation: `I can ${base(w.meaning)}.`, tokens: [t("Je", "I"), t("peux", "can"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Il faut ${w.head}.`, translation: `You have to ${base(w.meaning)}.`, tokens: [t("Il faut", "one must"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Nous allons ${w.head}.`, translation: `We're going to ${base(w.meaning)}.`, tokens: [t("Nous", "we"), t("allons", "are going to"), t(w.head, short(w.meaning)), t(".")] }),
  ],
  adjective: [
    (w) => ({ text: `C'est très ${w.head}.`, translation: `It's very ${short(w.meaning)}.`, tokens: [t("C'est", "it is"), t("très", "very"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `C'est ${w.head}.`, translation: `It's ${short(w.meaning)}.`, tokens: [t("C'est", "it is"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Ce n'est pas ${w.head}.`, translation: `It's not ${short(w.meaning)}.`, tokens: [t("Ce n'est pas", "it is not"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Il est ${w.head}.`, translation: `He is ${short(w.meaning)}.`, tokens: [t("Il", "he"), t("est", "is"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `C'est un peu ${w.head}.`, translation: `It's a bit ${short(w.meaning)}.`, tokens: [t("C'est", "it is"), t("un peu", "a bit"), t(w.head, short(w.meaning)), t(".")] }),
  ],
  adverb: [
    (w) => ({ text: `Il parle ${w.head}.`, translation: `He speaks ${short(w.meaning)}.`, tokens: [t("Il", "he"), t("parle", "speaks"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `On mange ${w.head}.`, translation: `We eat ${short(w.meaning)}.`, tokens: [t("On", "we"), t("mange", "eat"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `Elle travaille ${w.head}.`, translation: `She works ${short(w.meaning)}.`, tokens: [t("Elle", "she"), t("travaille", "works"), t(w.head, short(w.meaning)), t(".")] }),
    (w) => ({ text: `C'est ${w.head}.`, translation: `It's ${short(w.meaning)}.`, tokens: [t("C'est", "it is"), t(w.head, short(w.meaning)), t(".")] }),
  ],
  number: [
    (w) => ({ text: `Le numéro ${w.head}, s'il vous plaît.`, translation: `Number ${short(w.meaning)}, please.`, tokens: [t("Le", "the"), t("numéro", "number"), t(w.head, short(w.meaning)), t(","), t("s'il vous plaît", "please"), t(".")] }),
    (w) => ({ text: `J'ai ${w.head} euros.`, translation: `I have ${short(w.meaning)} euros.`, tokens: [t("J'ai", "I have"), t(w.head, short(w.meaning)), t("euros", "euros"), t(".")] }),
  ],
  pronoun: [
    (w) => ({ text: `${cap(w.head)} est ici.`, translation: `${cap(short(w.meaning))} is here.`, tokens: [t(cap(w.head), short(w.meaning)), t("est", "is"), t("ici", "here"), t(".")] }),
    (w) => ({ text: `C'est ${w.head}.`, translation: `It's ${short(w.meaning)}.`, tokens: [t("C'est", "it is"), t(w.head, short(w.meaning)), t(".")] }),
  ],
  phrase: [
    (w) => ({ text: `${cap(w.head)} !`, translation: `${cap(short(w.meaning))}!`, tokens: [t(cap(w.head), short(w.meaning)), t("!")] }),
  ],
  interjection: [
    (w) => ({ text: `${cap(w.head)} !`, translation: `${cap(short(w.meaning))}!`, tokens: [t(cap(w.head), short(w.meaning)), t("!")] }),
  ],
  conjunction: [
    (w) => ({ text: `C'est bon, ${w.head} c'est cher.`, translation: `It's good, ${short(w.meaning)} it's expensive.`, tokens: [t("C'est", "it is"), t("bon", "good"), t(","), t(w.head, short(w.meaning)), t("c'est", "it is"), t("cher", "expensive"), t(".")] }),
  ],
  preposition: [
    (w) => ({ text: `C'est ${w.head} la maison.`, translation: `It's ${short(w.meaning)} the house.`, tokens: [t("C'est", "it is"), t(w.head, short(w.meaning)), t("la", "the"), t("maison", "house"), t(".")] }),
  ],
  determiner: [
    (w) => ({ text: `${cap(w.head)} café est bon.`, translation: `${cap(short(w.meaning))} coffee is good.`, tokens: [t(cap(w.head), short(w.meaning)), t("café", "coffee"), t("est", "is"), t("bon", "good"), t(".")] }),
  ],
};

const JA_FRAMES = {
  noun: [
    (w) => ({ text: `これは${w.head}です。`, translation: `This is ${anArt(base(w.meaning))}.`, tokens: [t("これ", "this", "これ"), t("は", "topic marker", "は"), t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `${w.head}が好きです。`, translation: `I like ${base(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("が", "subject marker", "が"), t("好き", "like", "すき"), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `これは私の${w.head}です。`, translation: `This is my ${base(w.meaning)}.`, tokens: [t("これ", "this", "これ"), t("は", "topic marker", "は"), t("私", "I", "わたし"), t("の", "'s", "の"), t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `${w.head}はどこですか。`, translation: `Where is ${theArt(base(w.meaning))}?`, tokens: [t(w.head, short(w.meaning), w.reading), t("は", "topic marker", "は"), t("どこ", "where", "どこ"), t("です", "is", "です"), t("か", "question marker", "か"), t("。")] }),
    (w) => ({ text: `${w.head}はありますか。`, translation: `Do you have ${base(w.meaning)}?`, tokens: [t(w.head, short(w.meaning), w.reading), t("は", "topic marker", "は"), t("あります", "there is", "あります"), t("か", "question marker", "か"), t("。")] }),
    (w) => ({ text: `${w.head}が必要です。`, translation: `I need ${base(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("が", "subject marker", "が"), t("必要", "necessary", "ひつよう"), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `${w.head}について話します。`, translation: `I'll talk about ${theArt(base(w.meaning))}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("について", "about", "について"), t("話します", "talk", "はなします"), t("。")] }),
    (w) => ({ text: `これは${w.head}じゃないです。`, translation: `This isn't ${anArt(base(w.meaning))}.`, tokens: [t("これ", "this", "これ"), t("は", "topic marker", "は"), t(w.head, short(w.meaning), w.reading), t("じゃないです", "is not", "じゃないです"), t("。")] }),
  ],
  verb: [
    (w) => ({ text: `${w.head}のが好きです。`, translation: `I like ${gerund(base(w.meaning))}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("の", "-ing (nominalizer)", "の"), t("が", "subject marker", "が"), t("好き", "like", "すき"), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `毎日${w.head}。`, translation: `I ${base(w.meaning)} every day.`, tokens: [t("毎日", "every day", "まいにち"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `${w.head}ことができます。`, translation: `I can ${base(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("こと", "the act of", "こと"), t("が", "subject marker", "が"), t("できます", "can do", "できます"), t("。")] }),
    (w) => ({ text: `よく${w.head}。`, translation: `I often ${base(w.meaning)}.`, tokens: [t("よく", "often", "よく"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `今から${w.head}。`, translation: `I'll ${base(w.meaning)} now.`, tokens: [t("今", "now", "いま"), t("から", "from", "から"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `${w.head}のが好きじゃないです。`, translation: `I don't like ${gerund(base(w.meaning))}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("の", "-ing (nominalizer)", "の"), t("が", "subject marker", "が"), t("好きじゃないです", "don't like", "すきじゃないです"), t("。")] }),
  ],
  adjective: [
    (w) => ({ text: `とても${w.head}です。`, translation: `It's very ${short(w.meaning)}.`, tokens: [t("とても", "very", "とても"), t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `${w.head}です。`, translation: `It's ${short(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `${w.head}ですね。`, translation: `It's ${short(w.meaning)}, isn't it?`, tokens: [t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("ね", "isn't it", "ね"), t("。")] }),
    (w) => ({ text: `本当に${w.head}です。`, translation: `It's really ${short(w.meaning)}.`, tokens: [t("本当に", "really", "ほんとうに"), t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `少し${w.head}です。`, translation: `It's a little ${short(w.meaning)}.`, tokens: [t("少し", "a little", "すこし"), t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
  ],
  adverb: [
    (w) => ({ text: `${w.head}食べます。`, translation: `I eat ${short(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("食べます", "eat", "たべます"), t("。")] }),
    (w) => ({ text: `${w.head}行きます。`, translation: `I go ${short(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("行きます", "go", "いきます"), t("。")] }),
    (w) => ({ text: `${w.head}話します。`, translation: `I speak ${short(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("話します", "speak", "はなします"), t("。")] }),
  ],
  number: [
    (w) => ({ text: `番号は${w.head}です。`, translation: `The number is ${short(w.meaning)}.`, tokens: [t("番号", "number", "ばんごう"), t("は", "topic marker", "は"), t(w.head, short(w.meaning), w.reading), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `${w.head}あります。`, translation: `There are ${short(w.meaning)}.`, tokens: [t(w.head, short(w.meaning), w.reading), t("あります", "there is", "あります"), t("。")] }),
  ],
  pronoun: [
    (w) => ({ text: `${w.head}は何ですか。`, translation: `What is ${short(w.meaning)}?`, tokens: [t(w.head, short(w.meaning), w.reading), t("は", "topic marker", "は"), t("何", "what", "なん"), t("です", "is", "です"), t("か", "question marker", "か"), t("。")] }),
    (w) => ({ text: `${w.head}は静かです。`, translation: `${cap(short(w.meaning))} is quiet.`, tokens: [t(w.head, short(w.meaning), w.reading), t("は", "topic marker", "は"), t("静か", "quiet", "しずか"), t("です", "is", "です"), t("。")] }),
  ],
  phrase: [
    (w) => ({ text: `${w.head}！`, translation: `${cap(short(w.meaning))}!`, tokens: [t(w.head, short(w.meaning), w.reading), t("！")] }),
    (w) => ({ text: `${w.head}と言います。`, translation: `You say "${short(w.meaning)}".`, tokens: [t(w.head, short(w.meaning), w.reading), t("と", "quote", "と"), t("言います", "say", "いいます"), t("。")] }),
  ],
  interjection: [
    (w) => ({ text: `${w.head}！`, translation: `${cap(short(w.meaning))}!`, tokens: [t(w.head, short(w.meaning), w.reading), t("！")] }),
  ],
  conjunction: [
    (w) => ({ text: `行きたいです。${w.head}、忙しいです。`, translation: `I want to go. ${cap(short(w.meaning))}, I'm busy.`, tokens: [t("行きたい", "want to go", "いきたい"), t("です", "is", "です"), t("。"), t(w.head, short(w.meaning), w.reading), t("、"), t("忙しい", "busy", "いそがしい"), t("です", "is", "です"), t("。")] }),
    (w) => ({ text: `食べます。${w.head}、寝ます。`, translation: `I eat. ${cap(short(w.meaning))}, I sleep.`, tokens: [t("食べます", "eat", "たべます"), t("。"), t(w.head, short(w.meaning), w.reading), t("、"), t("寝ます", "sleep", "ねます"), t("。")] }),
  ],
};

const ZH_FRAMES = {
  noun: [
    (w) => ({ text: `这是${w.head}。`, translation: `This is ${anArt(base(w.meaning))}.`, tokens: [t("这", "this", "zhè"), t("是", "is", "shì"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我喜欢${w.head}。`, translation: `I like ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("喜欢", "like", "xǐhuan"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `这是我的${w.head}。`, translation: `This is my ${base(w.meaning)}.`, tokens: [t("这", "this", "zhè"), t("是", "is", "shì"), t("我的", "my", "wǒde"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `${w.head}在哪里？`, translation: `Where is ${theArt(base(w.meaning))}?`, tokens: [t(w.head, short(w.meaning), w.reading), t("在", "is at", "zài"), t("哪里", "where", "nǎlǐ"), t("？")] }),
    (w) => ({ text: `我有${w.head}。`, translation: `I have ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("有", "have", "yǒu"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我需要${w.head}。`, translation: `I need ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("需要", "need", "xūyào"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `这是${w.head}吗？`, translation: `Is this ${anArt(base(w.meaning))}?`, tokens: [t("这", "this", "zhè"), t("是", "is", "shì"), t(w.head, short(w.meaning), w.reading), t("吗", "(question)", "ma"), t("？")] }),
    (w) => ({ text: `我没有${w.head}。`, translation: `I don't have ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("没有", "don't have", "méiyǒu"), t(w.head, short(w.meaning), w.reading), t("。")] }),
  ],
  verb: [
    (w) => ({ text: `我想${w.head}。`, translation: `I want to ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("想", "want to", "xiǎng"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我们一起${w.head}吧。`, translation: `Let's ${base(w.meaning)} together.`, tokens: [t("我们", "we", "wǒmen"), t("一起", "together", "yìqǐ"), t(w.head, short(w.meaning), w.reading), t("吧", "(suggestion)", "ba"), t("。")] }),
    (w) => ({ text: `我会${w.head}。`, translation: `I can ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("会", "can", "huì"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我每天${w.head}。`, translation: `I ${base(w.meaning)} every day.`, tokens: [t("我", "I", "wǒ"), t("每天", "every day", "měitiān"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `你${w.head}吗？`, translation: `Do you ${base(w.meaning)}?`, tokens: [t("你", "you", "nǐ"), t(w.head, short(w.meaning), w.reading), t("吗", "(question)", "ma"), t("？")] }),
    (w) => ({ text: `我喜欢${w.head}。`, translation: `I like to ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("喜欢", "like to", "xǐhuan"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我不${w.head}。`, translation: `I don't ${base(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("不", "not", "bù"), t(w.head, short(w.meaning), w.reading), t("。")] }),
  ],
  adjective: [
    (w) => ({ text: `这个很${w.head}。`, translation: `This one is very ${short(w.meaning)}.`, tokens: [t("这个", "this one", "zhège"), t("很", "very", "hěn"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `今天很${w.head}。`, translation: `Today is very ${short(w.meaning)}.`, tokens: [t("今天", "today", "jīntiān"), t("很", "very", "hěn"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我很${w.head}。`, translation: `I'm very ${short(w.meaning)}.`, tokens: [t("我", "I", "wǒ"), t("很", "very", "hěn"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `非常${w.head}。`, translation: `Very ${short(w.meaning)}.`, tokens: [t("非常", "extremely", "fēicháng"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `不太${w.head}。`, translation: `Not very ${short(w.meaning)}.`, tokens: [t("不太", "not very", "bútài"), t(w.head, short(w.meaning), w.reading), t("。")] }),
  ],
  adverb: [
    (w) => ({ text: `我${w.head}去。`, translation: `I ${short(w.meaning)} go.`, tokens: [t("我", "I", "wǒ"), t(w.head, short(w.meaning), w.reading), t("去", "go", "qù"), t("。")] }),
    (w) => ({ text: `这个${w.head}好。`, translation: `This one is ${short(w.meaning)} good.`, tokens: [t("这个", "this one", "zhège"), t(w.head, short(w.meaning), w.reading), t("好", "good", "hǎo"), t("。")] }),
  ],
  number: [
    (w) => ({ text: `号码是${w.head}。`, translation: `The number is ${short(w.meaning)}.`, tokens: [t("号码", "number", "hàomǎ"), t("是", "is", "shì"), t(w.head, short(w.meaning), w.reading), t("。")] }),
    (w) => ({ text: `我有${w.head}个。`, translation: `I have ${short(w.meaning)} of them.`, tokens: [t("我", "I", "wǒ"), t("有", "have", "yǒu"), t(w.head, short(w.meaning), w.reading), t("个", "(measure word)", "gè"), t("。")] }),
  ],
  pronoun: [
    (w) => ({ text: `${w.head}是我的。`, translation: `${cap(short(w.meaning))} is mine.`, tokens: [t(w.head, short(w.meaning), w.reading), t("是", "is", "shì"), t("我的", "mine", "wǒde"), t("。")] }),
    (w) => ({ text: `${w.head}在这里。`, translation: `${cap(short(w.meaning))} is here.`, tokens: [t(w.head, short(w.meaning), w.reading), t("在这里", "is here", "zài zhèlǐ"), t("。")] }),
  ],
  phrase: [
    (w) => ({ text: `${w.head}！`, translation: `${cap(short(w.meaning))}!`, tokens: [t(w.head, short(w.meaning), w.reading), t("！")] }),
    (w) => ({ text: `我说“${w.head}”。`, translation: `I say "${short(w.meaning)}".`, tokens: [t("我", "I", "wǒ"), t("说", "say", "shuō"), t(w.head, short(w.meaning), w.reading), t("。")] }),
  ],
  interjection: [
    (w) => ({ text: `${w.head}！`, translation: `${cap(short(w.meaning))}!`, tokens: [t(w.head, short(w.meaning), w.reading), t("！")] }),
  ],
  conjunction: [
    (w) => ({ text: `我想去，${w.head}我很忙。`, translation: `I want to go, ${short(w.meaning)} I'm very busy.`, tokens: [t("我", "I", "wǒ"), t("想", "want to", "xiǎng"), t("去", "go", "qù"), t("，"), t(w.head, short(w.meaning), w.reading), t("我", "I", "wǒ"), t("很", "very", "hěn"), t("忙", "busy", "máng"), t("。")] }),
  ],
};

/* ── per-language assembly ──────────────────────────────────── */

const LANGS = {
  fr: {
    rows: fr,
    frames: FR_FRAMES,
    hasReading: false,
    source: "Curated; frequency informed by OpenSubtitles (hermitdave/FrequencyWords); definitions cross-checked with Wiktionary",
    license: "CC BY-SA 4.0 (frequency list); original example sentences",
  },
  ja: {
    rows: ja,
    frames: JA_FRAMES,
    hasReading: true,
    source: "Curated; informed by JLPT N5–N3 lists and JMdict",
    license: "JMdict: CC BY-SA 4.0; original example sentences",
  },
  zh: {
    rows: zh,
    frames: ZH_FRAMES,
    hasReading: true,
    source: "Curated; informed by HSK 1–3 and CC-CEDICT",
    license: "CC-CEDICT: CC BY-SA 4.0; original example sentences",
  },
};

function buildLang(lang) {
  const { rows, frames, hasReading, source, license } = LANGS[lang];
  const outPath = join(OUT, `${lang}.json`);
  // hand-written examples live in the legacy snapshot — NOT in the build
  // output, or template sentences would freeze on the first run
  const legacyPath = join(dirname(fileURLToPath(import.meta.url)), "legacy", `${lang}.json`);
  const old = existsSync(legacyPath) ? JSON.parse(readFileSync(legacyPath, "utf8")) : [];
  const oldByHead = new Map(old.map((e) => [e.headword, e]));

  const errors = [];
  const seenHeads = new Set();
  const seenMeanings = new Map();
  const entries = rows.map((row, i) => {
    const rank = i + 1;
    const [head, readingOrMeaning, ...rest] = row;
    const reading = hasReading ? readingOrMeaning : null;
    // trailing framePin (4th/5th element) is legacy and now ignored — frame
    // choice is hashed so neighbouring words never share a template
    const [meaning, posCode, topicCodes] = hasReading ? rest : [readingOrMeaning, ...rest];

    if (!POS[posCode]) errors.push(`${lang} #${rank} ${head}: unknown pos code "${posCode}"`);
    const topics = [...(topicCodes ?? "")].map((c) => {
      if (!TOPICS[c]) errors.push(`${lang} #${rank} ${head}: unknown topic code "${c}"`);
      return TOPICS[c];
    });
    if (topics.length === 0) errors.push(`${lang} #${rank} ${head}: no topics`);
    if (seenHeads.has(head)) errors.push(`${lang} #${rank} ${head}: duplicate headword`);
    seenHeads.add(head);
    if (seenMeanings.has(meaning)) {
      console.warn(`  warn ${lang}: meaning "${meaning}" shared by ${seenMeanings.get(meaning)} and ${head}`);
    }
    seenMeanings.set(meaning, head);

    const pos = POS[posCode];
    const prev = oldByHead.get(head);
    const frameList = frames[pos] ?? frames.noun;
    const frame = frameList[hashStr(head + pos) % frameList.length];
    const w = { head, reading, meaning };
    const example = prev?.example ?? frame(w);

    const entry = { headword: head, meaning, pos, freqRank: rank, topics, difficulty: rank <= 200 ? 1 : rank <= 400 ? 2 : 3 };
    if (lang === "fr" && prev?.ipa) entry.ipa = prev.ipa;
    if (lang === "ja") {
      entry.kana = prev?.kana ?? reading;
      entry.romaji = prev?.romaji ?? kanaToRomaji(entry.kana) ?? undefined;
      if (!entry.romaji) errors.push(`${lang} #${rank} ${head}: could not derive romaji from "${entry.kana}"`);
    }
    if (lang === "zh") entry.pinyin = prev?.pinyin ?? reading;
    entry.example = example;
    entry.source = prev?.source ?? source;
    entry.license = prev?.license ?? license;

    if (!example.text.toLowerCase().includes(head.toLowerCase()) && !example.text.includes(cap(head))) {
      console.warn(`  warn ${lang} #${rank} ${head}: headword not found in example "${example.text}"`);
    }
    return entry;
  });

  if (rows.length !== 600) errors.push(`${lang}: expected 600 rows, got ${rows.length}`);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  writeFileSync(outPath, JSON.stringify(entries, null, 1) + "\n");
  console.log(`${lang}: wrote ${entries.length} entries (${[...oldByHead.keys()].filter((h) => seenHeads.has(h)).length} kept hand-written examples)`);
}

Object.assign(FRAMES_BY_LANG, { fr: FR_FRAMES, ja: JA_FRAMES, zh: ZH_FRAMES });

if (process.argv[1] && process.argv[1].endsWith("build.mjs")) {
  for (const lang of Object.keys(LANGS)) buildLang(lang);
  console.log("done.");
}
