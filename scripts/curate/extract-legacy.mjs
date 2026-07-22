// One-time: split the current generated JSON into legacy (hand-written)
// vs synthetic (matches a template's text output) examples.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { FRAMES_BY_LANG } from "./build.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "src", "data", "vocab", "generated");

for (const lang of ["fr", "ja", "zh"]) {
  const entries = JSON.parse(readFileSync(join(OUT, `${lang}.json`), "utf8"));
  const frames = FRAMES_BY_LANG[lang];
  const legacy = entries.filter((e) => {
    const list = frames[e.pos] ?? frames.noun;
    const w = { head: e.headword, reading: e.kana ?? e.pinyin ?? null, meaning: e.meaning };
    return !list.some((f) => f(w).text === e.example.text);
  });
  writeFileSync(join(HERE, "legacy", `${lang}.json`), JSON.stringify(legacy, null, 1) + "\n");
  console.log(lang, "legacy:", legacy.length, "of", entries.length);
}
