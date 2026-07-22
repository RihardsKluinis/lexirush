#!/usr/bin/env node
/**
 * Parse a local JMdict_e XML file (EDRDG, CC BY-SA 4.0) into candidate JSON.
 * Keeps only "common" entries (news1 / ichi1 / spec1 priority tags) to keep
 * the candidate pool beginner-relevant.
 *
 *   node scripts/ingest/jmdict.mjs path/to/JMdict_e
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [file] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node jmdict.mjs <path-to-JMdict_e-xml>");
  process.exit(1);
}

const xml = await readFile(file, "utf8");
const entries = [];
const COMMON = /<(?:ke|re)_pri>(?:news1|ichi1|spec1)<\/(?:ke|re)_pri>/;

for (const block of xml.split("<entry>").slice(1)) {
  const entry = block.split("</entry>")[0];
  if (!COMMON.test(entry)) continue;
  const kanji = matchAll(entry, /<keb>([^<]+)<\/keb>/g)[0] ?? null;
  const kana = matchAll(entry, /<reb>([^<]+)<\/reb>/g)[0] ?? null;
  if (!kana) continue;
  const glosses = matchAll(entry, /<gloss>([^<]+)<\/gloss>/g).slice(0, 5);
  const pos = matchAll(entry, /<pos>&([^;]+);<\/pos>/g).slice(0, 3);
  if (glosses.length === 0) continue;
  entries.push({ kanji, kana, glosses, pos });
}

const outDir = path.join(import.meta.dirname, "out");
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, "jmdict-common.json");
await writeFile(
  outFile,
  JSON.stringify(
    {
      source: "JMdict/EDICT (EDRDG)",
      license: "CC BY-SA 4.0 — https://www.edrdg.org/edrdg/licence.html",
      attribution: "This tool uses the JMdict dictionary file, property of the Electronic Dictionary Research and Development Group.",
      generatedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2
  )
);
console.log(`Parsed ${entries.length} common entries → ${outFile}`);

function matchAll(s, re) {
  const out = [];
  let m;
  while ((m = re.exec(s))) out.push(m[1]);
  return out;
}
