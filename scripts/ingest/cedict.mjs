#!/usr/bin/env node
/**
 * Parse a local CC-CEDICT file (cedict_ts.u8, CC BY-SA 4.0) into candidate JSON.
 *
 *   node scripts/ingest/cedict.mjs path/to/cedict_ts.u8
 *
 * Format per line:  Traditional Simplified [pin1 yin1] /gloss/gloss/.../
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [file] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node cedict.mjs <path-to-cedict_ts.u8>");
  process.exit(1);
}

const raw = await readFile(file, "utf8");
const LINE = /^(\S+) (\S+) \[([^\]]+)\] \/(.+)\/$/;

const entries = [];
for (const line of raw.split("\n")) {
  if (line.startsWith("#") || !line.trim()) continue;
  const m = LINE.exec(line.trim());
  if (!m) continue;
  const [, traditional, simplified, pinyin, glossBlob] = m;
  const glosses = glossBlob.split("/").filter((g) => g && !g.startsWith("see "));
  if (glosses.length === 0) continue;
  entries.push({ simplified, traditional, pinyin, glosses });
}

const outDir = path.join(import.meta.dirname, "out");
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, "cedict.json");
await writeFile(
  outFile,
  JSON.stringify(
    {
      source: "CC-CEDICT",
      license: "CC BY-SA 4.0",
      attribution: "CC-CEDICT © MDBG and contributors, https://www.mdbg.net/chinese/dictionary?page=cc-cedict",
      generatedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2
  )
);
console.log(`Parsed ${entries.length} entries → ${outFile}`);
