import { VOCAB } from "@/data/vocab";
import type { ExampleSentence, Language, SentenceToken, VocabEntry } from "./types";

type SentencePair = [text: string, translation: string];

type Lexeme = Pick<SentenceToken, "gloss" | "reading">;

const TEMPLATE_GLOSSES: Record<Language, Record<string, string>> = {
  fr: {
    voici: "here is", je: "I", cherche: "look for", où: "where", est: "is", sont: "are",
    ce: "this", "c'est": "it is", aime: "like", voudrais: "would like", il: "he / it",
    me: "me", faut: "need / must", on: "we / people", utilise: "use", connais: "know",
    regardez: "look", vais: "am going", veux: "want", peux: "can", nous: "we", allons: "are going",
    dois: "must", peut: "can", tu: "you", essayons: "let's try", de: "of / to", très: "very",
    ne: "not", pas: "not", un: "a / one", peu: "little", cela: "that", semble: "seems",
    vraiment: "really", assez: "quite", pourquoi: "why", tout: "everything", paraît: "seems",
    parle: "speaks", mange: "eats", elle: "she", travaille: "works", marche: "walks", répond: "answers",
    lisez: "read", apprends: "learn", "aujourd'hui": "today", pouvez: "can", répéter: "repeat",
    que: "what", veut: "wants", dire: "say / mean", ai: "have", entendu: "heard", dans: "in",
    une: "a", conversation: "conversation", écrivez: "write", vous: "you", plaît: "pleases",
    mémoriser: "memorize", reconnais: "recognize", maintenant: "now", phrase: "sentence",
    entraîne: "practice", à: "to", exemple: "example", avec: "with",
    "j'": "I", "c'": "this / it", "n'": "not", "m'": "me", "l'": "the",
    "s'": "if / oneself", "qu'": "that / what", "d'": "of / from", "t'": "you",
  },
  ja: {
    "これ": "this", "は": "topic marker", "です": "is / polite ending", "が": "subject marker",
    "好き": "like", "私": "I / me", "の": "of / nominalizer", "どこ": "where", "か": "question marker",
    "あります": "there is / have", "必要": "necessary", "について": "about", "話します": "speak / talk",
    "じゃない": "is not", "見ました": "saw", "大切": "important", "毎日": "every day",
    "こと": "thing / act", "できます": "can do", "よく": "often", "今": "now", "から": "from",
    "明日": "tomorrow", "一緒に": "together", "今日": "today", "前に": "before", "準備します": "prepare",
    "とても": "very", "ね": "isn't it", "本当に": "really", "少し": "a little", "食べます": "eat",
    "行きます": "go", "読みます": "read", "答えます": "answer", "という": "called / named",
    "言葉": "word", "を": "object marker", "勉強しています": "am studying", "もう一度": "once more",
    "言ってください": "please say", "どういう": "what kind of", "意味": "meaning", "聞きました": "heard",
    "と": "quotation marker", "書いてください": "please write", "覚えたい": "want to remember",
    "知っています": "know", "会話": "conversation", "で": "in / by", "使います": "use",
    "言う": "say", "練習": "practice", "します": "do", "文": "sentence", "作ります": "make",
  },
  zh: {
    "这": "this", "这是": "this is", "是": "is", "我": "I / me", "喜欢": "like", "的": "possessive particle",
    "在哪里": "where is", "在": "at / in", "哪里": "where", "有": "have", "需要": "need", "吗": "question particle",
    "没有": "do not have", "看见": "see", "了": "completed-action particle", "很": "very", "重要": "important",
    "想": "want", "我们": "we", "一起": "together", "吧": "suggestion particle", "会": "can / know how",
    "每天": "every day", "你": "you", "不": "not", "现在": "now", "明天": "tomorrow", "可以": "can",
    "这个": "this", "今天": "today", "非常": "extremely", "太": "too / very", "真的": "really",
    "去": "go", "好": "good", "说": "speak", "请": "please", "读": "read", "他": "he", "回答": "answer",
    "学习": "study", "再": "again", "一次": "one time", "什么": "what", "意思": "meaning", "听到": "hear",
    "写": "write", "记住": "remember", "认识": "know / recognize", "这个词": "this word", "词": "word",
    "对话": "conversation", "中": "in / middle", "使用": "use", "练习": "practice", "用": "use", "造句": "make a sentence",
  },
};

function meaning(entry: VocabEntry): string {
  return entry.meaning.split(/\s*[\/;]\s*/)[0].trim();
}

function normalizeLexeme(value: string): string {
  return value.normalize("NFC").replaceAll("’", "'").toLocaleLowerCase();
}

const lexicons = Object.fromEntries(
  (Object.keys(VOCAB) as Language[]).map((lang) => {
    const lexicon = new Map<string, Lexeme>();
    for (const entry of VOCAB[lang]) {
      lexicon.set(normalizeLexeme(entry.headword), {
        gloss: meaning(entry),
        reading: entry.kana ?? entry.pinyin,
      });
      for (const token of entry.example.tokens) {
        if (token.gloss) lexicon.set(normalizeLexeme(token.surface), token);
      }
    }
    for (const [surface, gloss] of Object.entries(TEMPLATE_GLOSSES[lang])) {
      lexicon.set(normalizeLexeme(surface), { gloss });
    }
    return [lang, lexicon];
  }),
) as Record<Language, Map<string, Lexeme>>;

const cjkLexemes = Object.fromEntries(
  (["ja", "zh"] as const).map((lang) => [
    lang,
    [...lexicons[lang].keys()]
      .filter((surface) => surface.length > 0 && !/\s/u.test(surface))
      .sort((a, b) => b.length - a.length),
  ]),
) as Record<"ja" | "zh", string[]>;

function tokenFor(surface: string, entry: VocabEntry, lexeme?: Lexeme): SentenceToken {
  const isCurrentWord = normalizeLexeme(surface) === normalizeLexeme(entry.headword);
  return {
    surface,
    gloss: isCurrentWord ? entry.meaning : lexeme?.gloss ?? "",
    reading: isCurrentWord ? entry.kana ?? entry.pinyin : lexeme?.reading,
  };
}

function tokenizeFrench(text: string, entry: VocabEntry): SentenceToken[] {
  const surfaces = text.match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*|[^\s]/gu) ?? [];
  return surfaces.flatMap((surface) => {
    const normalized = normalizeLexeme(surface);
    const apostrophe = normalized.indexOf("'");
    if (apostrophe > 0 && normalized !== "aujourd'hui") {
      const splitAt = apostrophe + 1;
      const prefix = surface.slice(0, splitAt);
      const stem = surface.slice(splitAt);
      return [
        tokenFor(prefix, entry, lexicons.fr.get(normalizeLexeme(prefix))),
        tokenFor(stem, entry, lexicons.fr.get(normalizeLexeme(stem))),
      ];
    }
    return tokenFor(surface, entry, lexicons.fr.get(normalized));
  });
}

function tokenizeCjk(text: string, entry: VocabEntry): SentenceToken[] {
  const lang = entry.lang as "ja" | "zh";
  const lexicon = lexicons[lang];
  const current = normalizeLexeme(entry.headword);
  const candidates = current.length > 0
    ? [current, ...cjkLexemes[lang].filter((surface) => surface !== current)]
    : cjkLexemes[lang];
  const tokens: SentenceToken[] = [];

  for (let offset = 0; offset < text.length;) {
    const rest = normalizeLexeme(text.slice(offset));
    const match = candidates.find((surface) => rest.startsWith(surface));
    if (match) {
      const surface = text.slice(offset, offset + match.length);
      tokens.push(tokenFor(surface, entry, lexicon.get(match)));
      offset += match.length;
      continue;
    }

    const point = String.fromCodePoint(text.codePointAt(offset)!);
    tokens.push({ surface: point, gloss: "" });
    offset += point.length;
  }

  return tokens;
}

function tokenize(text: string, entry: VocabEntry): SentenceToken[] {
  return entry.lang === "fr" ? tokenizeFrench(text, entry) : tokenizeCjk(text, entry);
}

function tokenizeCurated(entry: VocabEntry): SentenceToken[] {
  if (entry.lang !== "fr") return entry.example.tokens;

  return entry.example.tokens.flatMap((curated) => {
    const parts = tokenizeFrench(curated.surface, entry);
    const words = parts.filter((part) => /[\p{L}\p{M}\p{N}]/u.test(part.surface));
    if (curated.gloss && words.length === 1 && !words[0].gloss) words[0].gloss = curated.gloss;
    return parts;
  });
}

const frenchPlural = (headword: string) => /^(les |des )/i.test(headword);

function semanticExamples(entry: VocabEntry): SentencePair[] {
  const h = entry.headword;
  const m = meaning(entry);

  if (entry.lang === "fr") {
    if (entry.pos === "noun") return [
      [`Voici ${h}.`, `Here is ${m}.`], [`Je cherche ${h}.`, `I'm looking for ${m}.`],
      [`Où ${frenchPlural(h) ? "sont" : "est"} ${h} ?`, `Where ${frenchPlural(h) ? "are" : "is"} ${m}?`],
      [`${frenchPlural(h) ? "Ce sont" : "C'est"} ${h}.`, `${frenchPlural(h) ? "These are" : "It's"} ${m}.`],
      [`J'aime ${h}.`, `I like ${m}.`], [`Je voudrais ${h}.`, `I would like ${m}.`],
      [`Il me faut ${h}.`, `I need ${m}.`], [`On utilise ${h}.`, `We use ${m}.`],
      [`Je connais ${h}.`, `I know ${m}.`], [`Regardez ${h}.`, `Look at ${m}.`],
    ];
    if (entry.pos === "verb") return [
      [`Je vais ${h}.`, `I'm going to ${m}.`], [`J'aime ${h}.`, `I like to ${m}.`],
      [`Je veux ${h}.`, `I want to ${m}.`], [`Je peux ${h}.`, `I can ${m}.`],
      [`Il faut ${h}.`, `You have to ${m}.`], [`Nous allons ${h}.`, `We're going to ${m}.`],
      [`Je dois ${h}.`, `I must ${m}.`], [`On peut ${h}.`, `We can ${m}.`],
      [`Tu veux ${h} ?`, `Do you want to ${m}?`], [`Essayons de ${h}.`, `Let's try to ${m}.`],
    ];
    if (entry.pos === "adjective") return [
      [`C'est très ${h}.`, `It's very ${m}.`], [`C'est ${h}.`, `It's ${m}.`],
      [`Ce n'est pas ${h}.`, `It's not ${m}.`], [`Il est ${h}.`, `It is ${m}.`],
      [`C'est un peu ${h}.`, `It's a little ${m}.`], [`Cela semble ${h}.`, `That seems ${m}.`],
      [`C'est vraiment ${h}.`, `It's really ${m}.`], [`C'est assez ${h}.`, `It's quite ${m}.`],
      [`Pourquoi est-ce ${h} ?`, `Why is it ${m}?`], [`Tout paraît ${h}.`, `Everything seems ${m}.`],
    ];
    if (entry.pos === "adverb") return [
      [`Il parle ${h}.`, `He speaks ${m}.`], [`On mange ${h}.`, `We eat ${m}.`],
      [`Elle travaille ${h}.`, `She works ${m}.`], [`Je marche ${h}.`, `I walk ${m}.`],
      [`Il répond ${h}.`, `He answers ${m}.`], [`Lisez ${h}.`, `Read ${m}.`],
    ];
  }

  if (entry.lang === "ja") {
    if (entry.pos === "noun") return [
      [`これは${h}です。`, `This is ${m}.`], [`${h}が好きです。`, `I like ${m}.`],
      [`これは私の${h}です。`, `This is my ${m}.`], [`${h}はどこですか。`, `Where is ${m}?`],
      [`${h}はありますか。`, `Do you have ${m}?`], [`${h}が必要です。`, `I need ${m}.`],
      [`${h}について話します。`, `I'll talk about ${m}.`], [`これは${h}じゃないです。`, `This isn't ${m}.`],
      [`${h}を見ました。`, `I saw ${m}.`], [`${h}は大切です。`, `${m} is important.`],
    ];
    if (entry.pos === "verb") return [
      [`${h}のが好きです。`, `I like to ${m}.`], [`毎日${h}。`, `I ${m} every day.`],
      [`${h}ことができます。`, `I can ${m}.`], [`よく${h}。`, `I often ${m}.`],
      [`今から${h}。`, `I'll ${m} now.`], [`${h}のが好きじゃないです。`, `I don't like to ${m}.`],
      [`明日${h}。`, `I'll ${m} tomorrow.`], [`一緒に${h}。`, `Let's ${m} together.`],
      [`今日は${h}。`, `I'll ${m} today.`], [`${h}前に準備します。`, `I prepare before I ${m}.`],
    ];
    if (entry.pos === "adjective") return [
      [`とても${h}です。`, `It's very ${m}.`], [`${h}です。`, `It's ${m}.`],
      [`${h}ですね。`, `It's ${m}, isn't it?`], [`本当に${h}です。`, `It's really ${m}.`],
      [`少し${h}です。`, `It's a little ${m}.`], [`今日は${h}です。`, `Today is ${m}.`],
    ];
    if (entry.pos === "adverb") return [
      [`${h}食べます。`, `I eat ${m}.`], [`${h}行きます。`, `I go ${m}.`],
      [`${h}話します。`, `I speak ${m}.`], [`${h}読みます。`, `I read ${m}.`],
      [`${h}答えます。`, `I answer ${m}.`],
    ];
  }

  if (entry.lang === "zh") {
    if (entry.pos === "noun") return [
      [`这是${h}。`, `This is ${m}.`], [`我喜欢${h}。`, `I like ${m}.`],
      [`这是我的${h}。`, `This is my ${m}.`], [`${h}在哪里？`, `Where is ${m}?`],
      [`我有${h}。`, `I have ${m}.`], [`我需要${h}。`, `I need ${m}.`],
      [`这是${h}吗？`, `Is this ${m}?`], [`我没有${h}。`, `I don't have ${m}.`],
      [`我看见${h}了。`, `I saw ${m}.`], [`${h}很重要。`, `${m} is important.`],
    ];
    if (entry.pos === "verb") return [
      [`我想${h}。`, `I want to ${m}.`], [`我们一起${h}吧。`, `Let's ${m} together.`],
      [`我会${h}。`, `I can ${m}.`], [`我每天${h}。`, `I ${m} every day.`],
      [`你${h}吗？`, `Do you ${m}?`], [`我喜欢${h}。`, `I like to ${m}.`],
      [`我不${h}。`, `I don't ${m}.`], [`我现在${h}。`, `I ${m} now.`],
      [`我明天${h}。`, `I'll ${m} tomorrow.`], [`我们可以${h}。`, `We can ${m}.`],
    ];
    if (entry.pos === "adjective") return [
      [`这个很${h}。`, `This is very ${m}.`], [`今天很${h}。`, `Today is very ${m}.`],
      [`我很${h}。`, `I'm very ${m}.`], [`非常${h}。`, `It's extremely ${m}.`],
      [`不太${h}。`, `It's not very ${m}.`], [`真的很${h}。`, `It's really ${m}.`],
    ];
    if (entry.pos === "adverb") return [
      [`我${h}去。`, `I go ${m}.`], [`这个${h}好。`, `This is ${m} good.`],
      [`我${h}说。`, `I speak ${m}.`], [`请${h}读。`, `Please read ${m}.`],
      [`他${h}回答。`, `He answers ${m}.`],
    ];
  }

  return [];
}

function safeFallbacks(entry: VocabEntry): SentencePair[] {
  const h = entry.headword;
  if (entry.lang === "fr") return [
    [`J'apprends « ${h} » aujourd'hui.`, `I'm learning “${h}” today.`],
    [`Pouvez-vous répéter « ${h} » ?`, `Can you repeat “${h}”?`],
    [`Que veut dire « ${h} » ?`, `What does “${h}” mean?`],
    [`J'ai entendu « ${h} » dans une conversation.`, `I heard “${h}” in a conversation.`],
    [`Écrivez « ${h} », s'il vous plaît.`, `Write “${h}”, please.`],
    [`Je veux mémoriser « ${h} ».`, `I want to memorize “${h}”.`],
    [`Je reconnais maintenant « ${h} ».`, `I recognize “${h}” now.`],
    [`On utilise « ${h} » dans une phrase.`, `We use “${h}” in a sentence.`],
    [`Je m'entraîne à dire « ${h} ».`, `I'm practicing saying “${h}”.`],
    [`Voici un exemple avec « ${h} ».`, `Here is an example with “${h}”.`],
  ];
  if (entry.lang === "ja") return [
    [`「${h}」という言葉を勉強しています。`, `I'm studying the word “${h}”.`],
    [`「${h}」をもう一度言ってください。`, `Please say “${h}” again.`],
    [`「${h}」はどういう意味ですか。`, `What does “${h}” mean?`],
    [`今日「${h}」を聞きました。`, `I heard “${h}” today.`],
    [`「${h}」と書いてください。`, `Please write “${h}”.`],
    [`「${h}」を覚えたいです。`, `I want to remember “${h}”.`],
    [`「${h}」という言葉を知っています。`, `I know the word “${h}”.`],
    [`会話で「${h}」を使います。`, `I use “${h}” in conversation.`],
    [`「${h}」を言う練習をします。`, `I practice saying “${h}”.`],
    [`「${h}」で文を作ります。`, `I make a sentence with “${h}”.`],
  ];
  return [
    [`我今天学习“${h}”。`, `I'm learning “${h}” today.`],
    [`请再说一次“${h}”。`, `Please say “${h}” again.`],
    [`“${h}”是什么意思？`, `What does “${h}” mean?`],
    [`我今天听到了“${h}”。`, `I heard “${h}” today.`],
    [`请写“${h}”。`, `Please write “${h}”.`],
    [`我想记住“${h}”。`, `I want to remember “${h}”.`],
    [`我认识“${h}”这个词。`, `I know the word “${h}”.`],
    [`我在对话中使用“${h}”。`, `I use “${h}” in conversation.`],
    [`我练习说“${h}”。`, `I practice saying “${h}”.`],
    [`我用“${h}”造句。`, `I make a sentence with “${h}”.`],
  ];
}

/** The curated sentence is always first; deterministic extras fill the set to ten. */
export function exampleSentencesFor(entry: VocabEntry): ExampleSentence[] {
  const examples: ExampleSentence[] = [{
    ...entry.example,
    tokens: tokenizeCurated(entry),
  }];
  const seen = new Set([entry.example.text]);
  for (const [text, translation] of [...semanticExamples(entry), ...safeFallbacks(entry)]) {
    if (seen.has(text)) continue;
    seen.add(text);
    examples.push({ text, translation, tokens: tokenize(text, entry) });
    if (examples.length === 10) break;
  }
  return examples;
}
