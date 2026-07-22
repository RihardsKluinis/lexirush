#!/usr/bin/env node
/**
 * Download an OpenSubtitles frequency list (hermitdave/FrequencyWords, CC BY-SA 4.0)
 * and emit the top-N as candidate JSON for curation.
 *
 *   node scripts/ingest/frequency.mjs fr 2000
 *   langs: fr | ja | zh_cn (any code present in the repo works)
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [lang = "fr", topN = "2000"] = process.argv.slice(2);
const N = Number(topN);

const url = `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/${lang}/${lang}_50k.txt`;

const res = await fetch(url);
if (!res.ok) {
  console.error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
  process.exit(1);
}
const text = await res.text();

const entries = text
  .split("\n")
  .filter(Boolean)
  .slice(0, N)
  .map((line, i) => {
    const [word, count] = line.trim().split(/\s+/);
    return { rank: i + 1, word, count: Number(count) };
  });

const outDir = path.join(import.meta.dirname, "out");
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, `frequency-${lang}.json`);
await writeFile(
  outFile,
  JSON.stringify(
    {
      source: "hermitdave/FrequencyWords (OpenSubtitles 2018)",
      license: "CC BY-SA 4.0",
      url,
      generatedAt: new Date().toISOString(),
      entries,
    },
    null,
    2
  )
);
console.log(`Wrote ${entries.length} entries → ${outFile}`);
